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

// 批量也放开 (Owner 2026-11-29, ARCHITECTURE §6.1, 2042) end to end: a batch sends one
// pool_choice with every cell; the preflight prices each cell from it, any tier, and refuses a
// batch that mixes pools; the cells are then paid from that pool.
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

describe('a batch paid from the pool it chose', () => {
  it('runs a 2K batch from free credits, never touching paid ones', async () => {
    const { userId, cells, deps } = await setup(500, 40)
    const chosen = cells('free')
    const quote = await preflightBatch(deps.db, userId, chosen, deps.provider)
    expect(quote).toMatchObject({ total_credits: 40, batch_size: 2 })
    const jobs = await Promise.all(chosen.map((cell, index) => runGeneration(deps, toGenerationRequest(userId, { ...cell, ...quote, ...quote.cells[index] }))))
    expect(jobs.map((job) => [job.status, job.credit_pool])).toEqual([['succeeded', 'free'], ['succeeded', 'free']])
    expect(await profileOf(sql, userId)).toMatchObject({ credits: 500, free_credits: 0 })
    // The batch ZIP packs both free cells as their corner-marked copies, never the originals.
    const archive = await batchArchive(deps.db, userId, quote.batch_id)
    expect(archive.files.map((file) => file.key).sort()).toEqual(jobs.map((job) => `inputs/${userId}/downloads/${job.id}-marked-p2c-white.jpg`).sort())
    // Unlocking one cell (2044) puts its clean original in the ZIP instead; the other stays marked.
    await sql.query('select unlock_work($1, $2)', [userId, jobs[0]!.id])
    const after = await batchArchive(deps.db, userId, quote.batch_id)
    expect(after.files.map((file) => file.key).sort()).toEqual([
      `outputs/${userId}/${jobs[0]!.id}.png`, `inputs/${userId}/downloads/${jobs[1]!.id}-marked-p2c-white.jpg`,
    ].sort())
  })

  it('runs a 1K batch from paid credits when it chose paid', async () => {
    const { userId, cells, deps } = await setup(20, 500)
    const chosen = cells('paid', '1k')
    const quote = await preflightBatch(deps.db, userId, chosen, deps.provider)
    const jobs = await Promise.all(chosen.map((cell, index) => runGeneration(deps, toGenerationRequest(userId, { ...cell, ...quote, ...quote.cells[index] }))))
    expect(jobs.map((job) => job.credit_pool)).toEqual(['paid', 'paid'])
    expect(await profileOf(sql, userId)).toMatchObject({ credits: 0, free_credits: 500 })
  })

  it('refuses a batch its chosen pool cannot cover, and one that mixes pools', async () => {
    const { userId, cells, deps } = await setup(500, 39)
    await expect(preflightBatch(deps.db, userId, cells('free'), deps.provider)).rejects.toMatchObject({ code: 'CREDITS_INSUFFICIENT' })
    const [first, second] = [cells('paid')[0]!, cells('free')[1]!]
    await expect(preflightBatch(deps.db, userId, [first, second], deps.provider)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  })
})
