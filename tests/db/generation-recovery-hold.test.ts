import { randomUUID } from 'node:crypto'

import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { callRpc } from '@/core/billing'
import { listOwnJobs, listOwnRunning, reserveJob } from '@/core/jobs'

import { serviceSupabase } from './supabase-env'
import { anonClient, connectAdmin, createPricedTemplate, createUser, ledgerOf, profileOf, serviceClient } from './helpers'

// Seedream recovery D (SQL 2072): a held job stays 'running' until exactly one of confirm_job,
// refund_job (the recovery cron's) or the stale sweep's refund ends it.

const service = serviceClient()
let db: Client
let templateId: string

const note = { error_code: 'PROVIDER_FAILED', input_keys: [], keep_alpha: false, shape: { resolution: '2k', aspect_ratio: '1:1', source: null } }
const attempts = [{ n: 1, reason: 'truncated_body', maybe_billed: true, client_request_id: 'sv-a1b2c3d4e5f6-1' }]
const hold = (jobId: string, over: Record<string, unknown> = {}) => callRpc(service, 'hold_generation_job',
  { p_job_id: jobId, p_hold: '8 minutes', p_recovery: note, p_attempts: attempts, ...over }, z.boolean())
const claim = (limit = 50) => callRpc(service, 'claim_held_generation_jobs', { p_limit: limit, p_lease: '70 seconds' }, z.array(z.object({ id: z.string() })))
const confirm = (jobId: string) => callRpc(service, 'confirm_job', { p_job_id: jobId, p_output_key: `outputs/x/${jobId}.png`, p_provider_usage: null, p_cost_usd: null, p_kept_inputs: null }, z.unknown())
const refund = (jobId: string) => callRpc(service, 'refund_job', { p_job_id: jobId, p_error_code: 'PROVIDER_FAILED' }, z.unknown())
const rowOf = async (jobId: string) => (await db.query<{ status: string; recovery_until: Date | null; created_at: Date; recovery: unknown; provider_attempts: unknown }>(
  'select status, recovery_until, created_at, recovery, provider_attempts from public.generation_jobs where id = $1', [jobId])).rows[0]!

async function running(user: string, age = '0 seconds') {
  const jobId = randomUUID()
  await reserveJob(service, { jobId, userId: user, module: 'image', templateId, source: 'web', inputs: { resolution: '2k' } })
  await db.query(`update public.generation_jobs set created_at = now() - interval '${age}' where id = $1`, [jobId])
  return jobId
}

const left: string[] = []

beforeAll(async () => {
  db = await connectAdmin()
  templateId = await createPricedTemplate(db, { '1k': 3, '2k': 3, '4k': 5 })
})

afterAll(async () => {
  // Never left running for the sweep tests of other files.
  for (const jobId of left) await refund(jobId).catch(() => undefined)
  await db.end()
})

describe('hold_generation_job', () => {
  it('holds a running job once, for the hold or until 13 minutes after it started, whichever is first', async () => {
    const user = await createUser(db, { credits: 30 })
    const fresh = await running(user)
    const older = await running(user, '7 minutes')
    left.push(fresh, older)
    expect(await hold(fresh)).toBe(true)
    expect(await hold(fresh)).toBe(false)
    expect(await hold(older)).toBe(true)
    const a = await rowOf(fresh)
    expect(a).toMatchObject({ status: 'running', recovery: note, provider_attempts: attempts })
    expect(a.recovery_until!.getTime() - Date.now()).toBeGreaterThan(7.5 * 60_000)
    const b = await rowOf(older)
    expect(b.recovery_until!.getTime() - b.created_at.getTime()).toBe(13 * 60_000)
    // Held, not settled: the credits stay reserved.
    expect((await profileOf(db, user)).credits).toBe(24)
  })

  it('never holds a settled job or one too close to the stale sweep', async () => {
    const user = await createUser(db, { credits: 30 })
    const done = await running(user)
    await refund(done)
    const late = await running(user, '12 minutes')
    left.push(late)
    expect(await hold(done)).toBe(false)
    expect(await hold(late)).toBe(false)
    expect((await rowOf(late)).recovery_until).toBeNull()
  })

  it('refuses a hold over 10 minutes or without an error code', async () => {
    const user = await createUser(db, { credits: 30 })
    const jobId = await running(user)
    left.push(jobId)
    await expect(hold(jobId, { p_hold: '20 minutes' })).rejects.toThrow()
    await expect(hold(jobId, { p_recovery: { ...note, error_code: '' } })).rejects.toThrow()
  })
})

describe('claim_held_generation_jobs', () => {
  it('leases each held running job to one run at a time, and never an unheld or settled one', async () => {
    const user = await createUser(db, { credits: 30 })
    const heldJob = await running(user)
    const plain = await running(user)
    const settled = await running(user)
    left.push(heldJob, plain)
    await hold(heldJob)
    await hold(settled)
    await confirm(settled)
    const first = (await claim()).map((row) => row.id)
    expect(first).toContain(heldJob)
    expect(first).not.toContain(plain)
    expect(first).not.toContain(settled)
    expect((await claim()).map((row) => row.id)).not.toContain(heldJob)
    await db.query("update public.generation_jobs set recovery_claimed_until = now() - interval '1 second' where id = $1", [heldJob])
    expect((await claim()).map((row) => row.id)).toContain(heldJob)
  })

  it('two runs claiming at once never get the same job', async () => {
    const user = await createUser(db, { credits: 30 })
    const jobs: string[] = [await running(user), await running(user), await running(user)]
    left.push(...jobs)
    for (const jobId of jobs) await hold(jobId)
    const [a, b] = await Promise.all([claim(), claim()])
    const ours = (rows: { id: string }[]) => rows.map((row) => row.id).filter((id) => jobs.includes(id))
    expect(ours(a).filter((id) => ours(b).includes(id))).toEqual([])
    expect([...ours(a), ...ours(b)].sort()).toEqual([...jobs].sort())
  })
})

describe('one outcome per held job', () => {
  it('a confirm and a refund racing: exactly one wins, and the credits match it', async () => {
    for (let round = 0; round < 5; round++) {
      const user = await createUser(db, { credits: 10 })
      const jobId = await running(user)
      await hold(jobId)
      const [confirmed, refunded] = await Promise.allSettled([confirm(jobId), refund(jobId)])
      expect([confirmed.status, refunded.status].filter((status) => status === 'fulfilled')).toHaveLength(1)
      const { status } = await rowOf(jobId)
      expect((await profileOf(db, user)).credits).toBe(status === 'succeeded' ? 7 : 10)
      expect(status).toBe(confirmed.status === 'fulfilled' ? 'succeeded' : 'failed')
      // One reservation, and a refund row only when the refund won: never two, never neither.
      const rows = (await ledgerOf(db, user)).filter((entry) => entry.idempotency_key.includes(jobId))
      expect(rows.filter((entry) => entry.delta < 0)).toHaveLength(1)
      expect(rows.filter((entry) => entry.delta > 0)).toHaveLength(status === 'failed' ? 1 : 0)
      expect(rows.reduce((sum, entry) => sum + entry.delta, 0)).toBe(status === 'failed' ? 0 : -3)
    }
  })

  it('the stale sweep still refunds a held job past 15 minutes, once; a late confirm is refused', async () => {
    const user = await createUser(db, { credits: 10 })
    const jobId = await running(user)
    await hold(jobId)
    await db.query("update public.generation_jobs set created_at = now() - interval '16 minutes' where id = $1", [jobId])
    // The sweep only touches jobs created after its feature shipped (1760): as if two days ago.
    const saved = (await db.query("select value from public.system_settings where key = 'generation_sweep_since'")).rows[0]?.value
    await db.query("update public.system_settings set value = to_jsonb(now() - interval '2 days') where key = 'generation_sweep_since'")
    try {
      await callRpc(service, 'sweep_stale_generation_jobs', { p_older_than: '15 minutes', p_limit: 200 }, z.number())
    } finally {
      await db.query("update public.system_settings set value = $1 where key = 'generation_sweep_since'", [JSON.stringify(saved)])
    }
    expect((await rowOf(jobId)).status).toBe('failed')
    await expect(confirm(jobId)).rejects.toThrow()
    await refund(jobId)
    expect((await profileOf(db, user)).credits).toBe(10)
  })
})

describe('what the user sees while a job is held', () => {
  it('a held job stays in progress past six minutes; an unheld one of the same age does not', async () => {
    const user = await createUser(db, { credits: 30 })
    const heldJob = await running(user, '7 minutes')
    const dead = await running(user, '7 minutes')
    left.push(heldJob, dead)
    await hold(heldJob)
    const now = new Date()
    const company = (await listOwnRunning(serviceSupabase(), user, now)).map((job) => job.id)
    expect(company).toContain(heldJob)
    expect(company).not.toContain(dead)
    const personal = (await listOwnJobs(serviceSupabase(), user, now)).running.map((job) => job.id)
    expect(personal).toContain(heldJob)
    expect(personal).not.toContain(dead)
  })
})

describe('grants', () => {
  it('neither function is executable by anon or a signed-in user', async () => {
    for (const fn of ['public.hold_generation_job(uuid, interval, jsonb, jsonb, jsonb, numeric)', 'public.claim_held_generation_jobs(integer, interval)']) {
      for (const role of ['anon', 'authenticated', 'public']) {
        const { rows } = await db.query<{ ok: boolean }>('select has_function_privilege($1, $2, \'execute\') as ok', [role, fn])
        expect(rows[0]!.ok).toBe(false)
      }
    }
  })

  it('neither function is callable by browsers', async () => {
    for (const [fn, args] of [
      ['hold_generation_job', { p_job_id: randomUUID(), p_hold: '8 minutes', p_recovery: note, p_attempts: [] }],
      ['claim_held_generation_jobs', { p_limit: 1, p_lease: '70 seconds' }],
    ] as const) {
      const response = await anonClient().rpc(fn, args)
      expect(response.error).not.toBeNull()
    }
  })
})
