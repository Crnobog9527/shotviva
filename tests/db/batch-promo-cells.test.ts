import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'

import { row } from './affiliate-fixtures'
import { seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner, refused } from './partner-promo-fixtures'

// Batch cells and the free pool. 2036 (Owner 2026-11-28) let a 1K free cell through only for an
// affiliate org member; since 2042 (Owner 2026-11-29 「批量也放开」) any account's free credits and
// any seat's promotion share pay batch cells at any tier, as single photos, one pool per batch.
let db: Client
let actor: string
let template: string
let m: Awaited<ReturnType<typeof months>>
const PRICE = { '1k': 10, '2k': 20 } as const
type Tier = keyof typeof PRICE
beforeAll(async () => { db = await connectAdmin() })
beforeEach(async () => {
  await db.query('begin')
  actor = await adminActor(db)
  m = await months(db)
  template = await seedTemplate(db, { visibleIn: ['web'], credits: { '1k': PRICE['1k'], '2k': PRICE['2k'], '3k': 30 } })
})
afterEach(async () => { await db.query('rollback') })
afterAll(async () => { await db.end() })

function cell(user: string, tier: Tier) {
  const inputs = { resolution: tier, attempt_id: randomUUID(), batch_id: randomUUID(), batch_position: 1, batch_size: 2, batch_templates: 1 }
  return row(db, "select credit_pool, credits_cost, batch_id from reserve_batch_cell($1,$2,'image',$3,$4,$5,null,null)",
    [randomUUID(), user, template, PRICE[tier], inputs]) as Promise<{ credit_pool: string; credits_cost: number; batch_id: string }>
}
const jobs = async (user: string) => Number((await row(db, 'select count(*) n from generation_jobs where user_id=$1', [user])).n)
const seat = (orgId: string, user: string) => row(db, 'select held_credits, held_promo_credits from org_members where org_id=$1 and user_id=$2', [orgId, user])

// An affiliate org (both pools filled) and one member holding 100 paid and 100 promotion credits.
async function member(ownFree = 0) {
  const { orgId, owner } = await partner(db, actor)
  await db.query('select admin_partner_promo_topup($1,$2)', [actor, { org_id: orgId, recipient: owner, period: m.current, credits: 5000, reason: 't', request_key: randomUUID() }])
  await db.query('select admin_org_grant($1,$2)', [actor, { org_id: orgId, kind: 'bank_grant', credits: 5000, request_id: 'bank:' + randomUUID() }])
  const staff = await createUser(db, { freeCredits: ownFree })
  await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [staff, orgId])
  await db.query('select org_allocate($1,$2,$3,$4)', [owner, staff, 100, randomUUID()])
  await db.query('select org_allocate_promo($1,$2,$3,$4)', [owner, staff, 100, randomUUID()])
  return { orgId, staff }
}

it('pays a plain account’s 1K batch cell from its free credits now (2042)', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 500 })
  expect(await cell(user, '1k')).toMatchObject({ credit_pool: 'free', credits_cost: PRICE['1k'] })
  expect(await cell(user, '2k')).toMatchObject({ credit_pool: 'paid', credits_cost: PRICE['2k'] })
  expect(await row(db, 'select credits, free_credits from profiles where id=$1', [user])).toMatchObject({ credits: 480, free_credits: 490 })
})

it('pays an affiliate org member’s 1K batch cell from the promotion share and 2K from the paid share', async () => {
  const { orgId, staff } = await member()
  expect(await cell(staff, '1k')).toMatchObject({ credit_pool: 'free', credits_cost: PRICE['1k'] })
  expect(await cell(staff, '2k')).toMatchObject({ credit_pool: 'paid', credits_cost: PRICE['2k'] })
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 80, held_promo_credits: 90 })
})

// The affiliate switch no longer matters (2042); with the workspace off the cell follows 2034 like
// a single photo: the promotion share when it covers the cell, else the member's own free credits.
it('pays the 1K batch cell whether or not the org runs the affiliate program, and with its workspace off', async () => {
  const { orgId, staff } = await member(500)
  await db.query('update orgs set affiliate_enabled=false where id=$1', [orgId])
  expect(await cell(staff, '1k')).toMatchObject({ credit_pool: 'free' })
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 100, held_promo_credits: 90 })
  await db.query('update orgs set affiliate_enabled=true, status=$2 where id=$1', [orgId, 'suspended'])
  expect(await cell(staff, '1k')).toMatchObject({ credit_pool: 'free' })
  expect(await jobs(staff)).toBe(2)
})
