import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { preflightBatch, runGeneration, toGenerationRequest } from '@/core/jobs'
import { newInputKey } from '@/core/storage'
import { jpeg } from '../fakes/images'
import { createMemoryStore } from '../fakes/memory-store'
import { row } from './affiliate-fixtures'
import { fakeProvider, seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner } from './partner-promo-fixtures'
import { serviceSupabase } from './supabase-env'

vi.mock('@/core/env', async importOriginal => {
  const actual = await importOriginal<typeof import('@/core/env')>()
  return { ...actual, serverEnv: () => ({ ...actual.serverEnv(), SUPABASE_SERVICE_ROLE_KEY: 'local-batch-test' }) }
})

// An org member's 1K batch end to end (Owner 2026-12-01: 「企业用户支持使用推广积分或者他们的付费积分
// 来使用批量创作功能。」, 2051): the preflight checks the batch against the org share it chose (paid by
// default, or the promotion share), never the other one; a cell that fails gives its credits back
// to the share that paid it.
let sql: Client
let template: string
const PRICE_1K = 10
beforeAll(async () => {
  sql = await connectAdmin()
  template = await seedTemplate(sql, { credits: { '1k': PRICE_1K, '2k': 20, '3k': 30 } })
})
afterAll(async () => { await sql.end() })

// An affiliate org with its workspace on and batch limits lifted, and one member holding `paid`
// and `promo` org credits; two uploaded photos.
async function member(paid: number, promo: number, cap?: number) {
  const actor = await adminActor(sql)
  const m = await months(sql)
  const { orgId, owner } = await partner(sql, actor)
  await sql.query('update public.orgs set batch_max=10, multi_template_max=2 where id=$1', [orgId])
  await sql.query('select admin_partner_promo_topup($1,$2)', [actor, { org_id: orgId, recipient: owner, period: m.current, credits: 5000, reason: 't', request_key: randomUUID() }])
  await sql.query('select admin_org_grant($1,$2)', [actor, { org_id: orgId, kind: 'bank_grant', credits: 5000, request_id: 'bank:' + randomUUID() }])
  const userId = await createUser(sql)
  await sql.query('select org_join($1,(select invite_token from orgs where id=$2))', [userId, orgId])
  if (paid) await sql.query('select org_allocate($1,$2,$3,$4)', [owner, userId, paid, randomUUID()])
  if (promo) await sql.query('select org_allocate_promo($1,$2,$3,$4)', [owner, userId, promo, randomUUID()])
  // Since 2056 the promotion share is the org's shared pool; a monthly cap limits it per member.
  if (cap !== undefined) await sql.query('select org_set_promo_limit($1,$2,$3)', [owner, { members: [userId], limit: cap }, randomUUID()])
  const r2 = createMemoryStore()
  const keys = [newInputKey(userId, 'image/jpeg'), newInputKey(userId, 'image/jpeg')]
  for (const key of keys) r2.upload(key, await jpeg(1024, 768), 'image/jpeg')
  const cells = keys.map((input_key, i) => ({ template_id: template, input_key, photo_name: `菜品${i}.jpg`, inputs: { aspect_ratio: '4:5' as const, resolution: '1k' as const } }))
  return { orgId, userId, cells, r2, db: serviceSupabase() }
}
const seat = (orgId: string, userId: string) => row(sql, 'select held_credits, held_promo_credits from org_members where org_id=$1 and user_id=$2', [orgId, userId])

describe('an org member\'s 1K batch', () => {
  const promo = <T extends object>(cells: T[]) => cells.map((cell) => ({ ...cell, pool_choice: 'promo' as const }))
  const paid = <T extends object>(cells: T[]) => cells.map((cell) => ({ ...cell, pool_choice: 'paid' as const }))
  it('passes the preflight on the share it chose, and is refused once that share is short', async () => {
    const enough = await member(20, 20)
    expect(await preflightBatch(enough.db, enough.userId, paid(enough.cells), fakeProvider().provider)).toMatchObject({ total_credits: 2 * PRICE_1K, batch_size: 2 })
    expect(await preflightBatch(enough.db, enough.userId, promo(enough.cells), fakeProvider().provider)).toMatchObject({ total_credits: 2 * PRICE_1K })
    // Paid short (19 of 20): 100 promotion credits never stand in for it, and the other way round.
    const paidShort = await member(19, 100)
    await expect(preflightBatch(paidShort.db, paidShort.userId, paid(paidShort.cells), fakeProvider().provider)).rejects.toMatchObject({ code: 'CREDITS_INSUFFICIENT' })
    // Promotion short because of the member's monthly cap (the pool has plenty): says what is left.
    const promoShort = await member(100, 0, 19)
    await expect(preflightBatch(promoShort.db, promoShort.userId, promo(promoShort.cells), fakeProvider().provider)).rejects.toMatchObject({ code: 'ORG_PROMO_LIMIT', remaining: 19 })
  })

  it('pays each cell from the share it chose and gives a failed one back to the shared pool', async () => {
    const { orgId, userId, cells, r2, db } = await member(30, 30)
    const chosen = promo(cells)
    const quote = await preflightBatch(db, userId, chosen, fakeProvider().provider)
    const ok = await runGeneration({ db, store: r2.store, provider: fakeProvider().provider, track: vi.fn() },
      toGenerationRequest(userId, { ...chosen[1]!, ...quote, ...quote.cells[1]! }))
    expect(ok).toMatchObject({ status: 'succeeded', credit_pool: 'free' })
    expect(await seat(orgId, userId)).toMatchObject({ held_credits: 30, held_promo_credits: 30 - PRICE_1K })
    const request = toGenerationRequest(userId, { ...chosen[0]!, ...quote, ...quote.cells[0]! })
    const deps = { db, store: r2.store, provider: fakeProvider('fail').provider, track: vi.fn() }
    await expect(runGeneration(deps, request)).rejects.toThrow()
    const failed = await row(sql, "select status, credit_pool, credits_cost from generation_jobs where user_id=$1 and status='failed'", [userId])
    expect(failed).toMatchObject({ status: 'failed', credit_pool: 'free', credits_cost: PRICE_1K })
    // 2056: the refund goes back to the org's promotion pool (queued, settled under the org lock).
    expect(await seat(orgId, userId)).toMatchObject({ held_credits: 30, held_promo_credits: 30 - 2 * PRICE_1K })
    expect(await row(sql, "select credits from org_pool_returns where org_id=$1 and pool='promo'", [orgId])).toEqual({ credits: PRICE_1K })
  })

  // Workspace off (2034): phase one SQL would fall back to the member's own free credits when the
  // promotion share does not cover a cell; runGeneration refuses that cell first.
  it('refuses a promo cell the promotion share does not cover when the workspace is off, never own free credits', async () => {
    const { orgId, userId, cells, r2, db } = await member(30, 30)
    const chosen = promo(cells)
    const quote = await preflightBatch(db, userId, chosen, fakeProvider().provider)
    await sql.query('update public.orgs set status=$2 where id=$1', [orgId, 'suspended'])
    await sql.query('update public.org_members set held_promo_credits=5 where org_id=$1 and user_id=$2', [orgId, userId])
    await sql.query('update public.profiles set free_credits=free_credits+500 where id=$1', [userId])
    const deps = { db, store: r2.store, provider: fakeProvider().provider, track: vi.fn() }
    await expect(runGeneration(deps, toGenerationRequest(userId, { ...chosen[0]!, ...quote, ...quote.cells[0]! }))).rejects.toMatchObject({ code: 'CREDITS_INSUFFICIENT' })
    expect(await row(sql, 'select count(*)::int n from generation_jobs where user_id=$1', [userId])).toEqual({ n: 0 })
  })

  // A batch page from before 2051 sends no choice and showed an affiliate member's 1K cells as
  // promotion credits, 2K as paid (1996 / 2036): each cell is checked and charged from that pool,
  // never the one the user did not see (control window review on #1046).
  it('charges an old page\'s cells without a choice to the pool that page showed', async () => {
    const { orgId, userId, cells, r2, db } = await member(30, 30)
    const old = [cells[0]!, { ...cells[1]!, inputs: { ...cells[1]!.inputs, resolution: '2k' as const } }]
    const quote = await preflightBatch(db, userId, old, fakeProvider().provider)
    expect(quote).toMatchObject({ total_credits: PRICE_1K + 20 })
    const deps = { db, store: r2.store, provider: fakeProvider().provider, track: vi.fn() }
    const jobs = await Promise.all(old.map((cell, i) => runGeneration(deps, toGenerationRequest(userId, { ...cell, ...quote, ...quote.cells[i]! }))))
    expect(jobs.map((job) => job.credit_pool)).toEqual(['free', 'paid'])
    expect(await seat(orgId, userId)).toMatchObject({ held_credits: 30 - 20, held_promo_credits: 30 - PRICE_1K })
    // The paid share alone could not have paid the 1K cell too: an old page's 1K is checked against
    // the promotion share (here capped at 0 this month).
    const short = await member(20, 0, 0)
    const shortOld = [short.cells[0]!, { ...short.cells[1]!, inputs: { ...short.cells[1]!.inputs, resolution: '2k' as const } }]
    await expect(preflightBatch(short.db, short.userId, shortOld, fakeProvider().provider)).rejects.toMatchObject({ code: 'ORG_PROMO_LIMIT' })
  })
})
