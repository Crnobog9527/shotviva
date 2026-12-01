import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { applyPurchase } from '@/core/billing'
import { batchArchive, preflightBatch, runGeneration, toGenerationRequest } from '@/core/jobs'
import { newInputKey } from '@/core/storage'
import { jpeg } from '../fakes/images'
import { createMemoryStore } from '../fakes/memory-store'
import { fakeProvider, seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser, profileOf, serviceClient } from './helpers'
import { serviceSupabase } from './supabase-env'

vi.mock('@/core/env', async importOriginal => {
  const actual = await importOriginal<typeof import('@/core/env')>()
  return { ...actual, serverEnv: () => ({ ...actual.serverEnv(), SUPABASE_SERVICE_ROLE_KEY: 'local-batch-test' }) }
})

// A personal account's batch is paid credits only (Owner 2026-12-01 「批量创作只能使用付费积分。」, 2051) end to
// end: the preflight and the cells take paid credits at every tier, 1K included, with a paid
// choice or none (older pages); a free or promo choice is refused before anything is charged.
let sql: Client
let template: string
beforeAll(async () => {
  sql = await connectAdmin()
  template = await seedTemplate(sql, { credits: { '1k': 10, '2k': 20, '3k': 30 } })
})
afterAll(async () => { await sql.end() })

// A Max account (batches allowed) with `paid` and `free` credits on top of the plan's, and two photos.
async function setup(paid: number, free: number) {
  const userId = await createUser(sql)
  await applyPurchase(serviceClient(), { userId, productId: 'max_monthly', eventId: randomUUID() })
  await sql.query('update public.profiles set credits=$2, free_credits=$3 where id=$1', [userId, paid, free])
  const r2 = createMemoryStore()
  const keys = [newInputKey(userId, 'image/jpeg'), newInputKey(userId, 'image/jpeg')]
  for (const key of keys) r2.upload(key, await jpeg(1024, 768), 'image/jpeg')
  const cells = (choice: 'paid' | 'free', resolution: '1k' | '2k' = '2k') =>
    keys.map((input_key, i) => ({ template_id: template, input_key, photo_name: `菜品${i}.jpg`, pool_choice: choice, inputs: { aspect_ratio: '4:5' as const, resolution } }))
  const deps = { db: serviceSupabase(), store: r2.store, provider: fakeProvider().provider, track: vi.fn() }
  return { userId, cells, deps }
}

describe('a batch is paid credits only', () => {
  it('refuses a batch that chose free credits, at any tier, charging nothing', async () => {
    const { userId, cells, deps } = await setup(500, 500)
    for (const tier of ['1k', '2k'] as const) {
      await expect(preflightBatch(deps.db, userId, cells('free', tier), deps.provider)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    }
    const [first, second] = [cells('paid')[0]!, cells('free')[1]!]
    await expect(preflightBatch(deps.db, userId, [first, second], deps.provider)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(await profileOf(sql, userId)).toMatchObject({ credits: 500, free_credits: 500 })
  })

  it('runs a 1K batch from paid credits, never touching free ones', async () => {
    const { userId, cells, deps } = await setup(20, 500)
    const chosen = cells('paid', '1k')
    const quote = await preflightBatch(deps.db, userId, chosen, deps.provider)
    expect(quote).toMatchObject({ total_credits: 20, batch_size: 2 })
    const jobs = await Promise.all(chosen.map((cell, index) => runGeneration(deps, toGenerationRequest(userId, { ...cell, ...quote, ...quote.cells[index] }))))
    expect(jobs.map((job) => [job.status, job.credit_pool])).toEqual([['succeeded', 'paid'], ['succeeded', 'paid']])
    expect(await profileOf(sql, userId)).toMatchObject({ credits: 0, free_credits: 500 })
  })

  // Phase one of 2051: reserve_batch_cell still takes a personal explicit free choice (2042), and
  // the proof does not sign the pool, so a cell preflighted as paid and then sent with 'free' /
  // 'promo' reaches runGeneration. It refuses the cell before anything is reserved.
  it.each(['free', 'promo'] as const)('refuses a personal %s batch cell in runGeneration, though SQL would take it', async (choice) => {
    const { userId, cells, deps } = await setup(500, 500)
    const chosen = cells('paid')
    const quote = await preflightBatch(deps.db, userId, chosen, deps.provider)
    const sent = toGenerationRequest(userId, { ...chosen[0]!, pool_choice: choice, ...quote, ...quote.cells[0] })
    await expect(runGeneration(deps, sent)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(await sql.query('select count(*)::int n from public.generation_jobs where user_id=$1', [userId])).toMatchObject({ rows: [{ n: 0 }] })
    expect(await profileOf(sql, userId)).toMatchObject({ credits: 500, free_credits: 500 })
  })

  // An older page sends no choice: its 1K cells are paid now (the 2036 promotion path is gone).
  it('prices an older page\'s 1K batch against paid credits alone', async () => {
    const { userId, cells, deps } = await setup(19, 500)
    const old = cells('paid', '1k').map((cell) => ({ template_id: cell.template_id, input_key: cell.input_key, photo_name: cell.photo_name, inputs: cell.inputs }))
    await expect(preflightBatch(deps.db, userId, old, deps.provider)).rejects.toMatchObject({ code: 'CREDITS_INSUFFICIENT' })
    await sql.query('update public.profiles set credits=20 where id=$1', [userId])
    const quote = await preflightBatch(deps.db, userId, old, deps.provider)
    const jobs = await Promise.all(old.map((cell, index) => runGeneration(deps, toGenerationRequest(userId, { ...cell, ...quote, ...quote.cells[index] }))))
    expect(jobs.map((job) => job.credit_pool)).toEqual(['paid', 'paid'])
    expect(await profileOf(sql, userId)).toMatchObject({ credits: 0, free_credits: 500 })
  })

  // Free cells made while batches took free credits (2036, 2042) are still packed as their marked
  // copies, never the originals, until unlocked (2044).
  it('packs a batch\'s older free cells as their marked copies', async () => {
    const { userId, cells, deps } = await setup(500, 0)
    const chosen = cells('paid')
    const quote = await preflightBatch(deps.db, userId, chosen, deps.provider)
    const jobs = await Promise.all(chosen.map((cell, index) => runGeneration(deps, toGenerationRequest(userId, { ...cell, ...quote, ...quote.cells[index] }))))
    await sql.query("update public.generation_jobs set credit_pool='free', visibility='public' where batch_id=$1", [quote.batch_id])
    const archive = await batchArchive(deps.db, userId, quote.batch_id)
    expect(archive.files.map((file) => file.key).sort()).toEqual(jobs.map((job) => `inputs/${userId}/downloads/${job.id}-marked-p2c-white.jpg`).sort())
    await sql.query('select unlock_work($1, $2)', [userId, jobs[0]!.id])
    const after = await batchArchive(deps.db, userId, quote.batch_id)
    expect(after.files.map((file) => file.key).sort()).toEqual([
      `outputs/${userId}/${jobs[0]!.id}.png`, `inputs/${userId}/downloads/${jobs[1]!.id}-marked-p2c-white.jpg`,
    ].sort())
  })
})
