import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ObjectStore } from '../storage'
import { runHeldRecovery, settleHeldJob, type HeldJob, type LookUp, type RecoveryDeps } from './held-recovery'

vi.mock('../moderation', () => ({ scheduleScreen: vi.fn() }))
vi.mock('../alerts', () => ({ noteGenerationFailure: vi.fn() }))
// Kept small: storing a recovered image is settle-generation's own storeOutput.
vi.mock('./settle-generation', () => ({
  storeOutput: vi.fn(async (store: ObjectStore, job: { userId: string; id: string }, output: { key: string; bytes: Uint8Array }) => {
    await store.put(output.key, output.bytes, 'image/png')
    return [`kept/${job.id}/1.jpg`]
  }),
}))

const USER = '00000000-0000-4000-8000-000000000001'
const JOB = '0123456789ab4000-8000-000000000002'.replace(/^(.{8})(.{4})(.{4})/, '$1-$2-$3')
const NOW = new Date('2026-12-09T12:10:00Z')

const row = (over: Record<string, unknown> = {}) => ({
  id: JOB, user_id: USER, module: 'image', template_id: 'tpl', inputs: { resolution: '2k' }, provider: 'ark-line', source: 'web',
  idempotency_key: null, status: 'running', credit_pool: 'paid', visibility: 'private', credits_cost: 90, output_key: null,
  error_code: null, created_at: '2026-12-09T12:00:00Z', finished_at: null,
  recovery_until: '2026-12-09T12:12:00Z',
  recovery: { error_code: 'PROVIDER_FAILED', input_keys: ['inputs/u/a.jpg'], keep_alpha: true, shape: { resolution: '2k', aspect_ratio: '1:1', source: null } },
  provider_attempts: [{ n: 1, reason: 'truncated_body', maybe_billed: true, client_request_id: 'sv-0123456789ab-1' }],
  provider_usage: null,
  ...over,
})

type Rpc = { fn: string; args: Record<string, unknown> }
function fixture(lookUp: LookUp, answers: Record<string, () => { data?: unknown; error?: { message: string } }> = {}) {
  const calls: Rpc[] = []
  const db = { rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args })
    const answer = answers[fn]?.() ?? { data: { ...row(), status: fn === 'refund_job' ? 'failed' : 'succeeded', output_key: 'k' } }
    return { data: answer.data ?? null, error: answer.error ?? null }
  }) }
  const put = vi.fn(async () => {})
  const remove = vi.fn(async () => {})
  const store = { put, delete: remove } as unknown as ObjectStore
  const deps = { db, store, lookUp, now: () => NOW } as unknown as RecoveryDeps
  return { deps, calls, put, remove }
}

const image = new Uint8Array([137, 80, 78, 71])
const billedImage = { generated_images: 1, input_images: 0, list_cost_cny: 0.25, cny_per_usd: 7.2, list_cost_usd: 0.034722 }

async function held(over: Record<string, unknown> = {}): Promise<HeldJob> {
  const { deps, calls } = fixture(async () => ({ usages: [], image: null }), { claim_held_generation_jobs: () => ({ data: [row(over)] }) })
  let job: HeldJob | undefined
  const lookUp: LookUp = async (j) => { job = j; return { usages: [], image: null } }
  await runHeldRecovery({ ...deps, lookUp })
  expect(calls[0]?.fn).toBe('claim_held_generation_jobs')
  return job!
}

describe('settling a held job (seedream recovery D)', () => {
  let job: HeldJob
  beforeEach(async () => { job = await held() })

  it('found: stores the image and confirms once, charging what the log billed', async () => {
    const lookUp = vi.fn<LookUp>(async () => ({ usages: [billedImage], image }))
    const { deps, calls, put } = fixture(lookUp)
    await expect(settleHeldJob(deps, job)).resolves.toBe('recovered')
    expect(lookUp).toHaveBeenCalledWith(job, ['sv-0123456789ab-1'])
    expect(put).toHaveBeenCalledWith(`outputs/${USER}/${JOB}.png`, image, 'image/png')
    expect(calls.map((c) => c.fn)).toEqual(['confirm_job'])
    expect(calls[0]!.args).toMatchObject({ p_job_id: JOB, p_output_key: `outputs/${USER}/${JOB}.png`, p_cost_usd: 0.034722,
      p_provider_usage: billedImage, p_kept_inputs: [`kept/${JOB}/1.jpg`] })
  })

  it('found twice (a retry Ark also answered): one image, both calls costed', async () => {
    const { deps, calls } = fixture(async () => ({ usages: [billedImage, billedImage], image }))
    await settleHeldJob(deps, job)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.args).toMatchObject({ p_cost_usd: 0.069444, p_provider_usage: expect.objectContaining({ generated_images: 2 }) })
  })

  it('found but refunded or deleted meanwhile: no charge, and the stored image is removed', async () => {
    for (const message of ['JOB_ALREADY_SETTLED', 'JOB_NOT_FOUND']) {
      const { deps, calls, remove } = fixture(async () => ({ usages: [billedImage], image }), { confirm_job: () => ({ error: { message } }) })
      await expect(settleHeldJob(deps, job)).resolves.toBe('settled_elsewhere')
      expect(calls.map((c) => c.fn)).toEqual(['confirm_job'])
      expect(remove).toHaveBeenCalledWith(`outputs/${USER}/${JOB}.png`)
      expect(remove).toHaveBeenCalledWith(`kept/${JOB}/1.jpg`)
    }
  })

  it('not found inside its window: nothing settled, looked at again next run', async () => {
    const { deps, calls } = fixture(async () => ({ usages: [], image: null }))
    await expect(settleHeldJob(deps, job)).resolves.toBe('left')
    expect(calls).toEqual([])
  })

  it('not found by recovery_until: refunded once with its own error, the billed calls costed', async () => {
    const late = { ...job, recoveryUntil: new Date(NOW.getTime() - 1) }
    const { deps, calls, remove } = fixture(async () => ({ usages: [billedImage], image: null }))
    await expect(settleHeldJob(deps, late)).resolves.toBe('refunded')
    expect(calls).toEqual([{ fn: 'refund_job', args: { p_job_id: JOB, p_error_code: 'PROVIDER_FAILED', p_provider_usage: billedImage, p_cost_usd: 0.034722 } }])
    expect(remove).toHaveBeenCalledWith(`outputs/${USER}/${JOB}-input.webp`)
  })

  it('a refund the sweep or a confirm got to first is left as it is', async () => {
    const late = { ...job, recoveryUntil: new Date(NOW.getTime() - 1) }
    const { deps } = fixture(async () => ({ usages: [], image: null }), { refund_job: () => ({ error: { message: 'JOB_ALREADY_SETTLED' } }) })
    await expect(settleHeldJob(deps, late)).resolves.toBe('settled_elsewhere')
  })

  it('the log cannot be read: nothing settled, even past the window (the stale sweep is the backstop)', async () => {
    const late = { ...job, recoveryUntil: new Date(NOW.getTime() - 1) }
    const { deps, calls } = fixture(async () => { throw new Error('TLS SearchLogs HTTP 500') })
    await expect(settleHeldJob(deps, late)).resolves.toBe('lookup_failed')
    expect(calls).toEqual([])
  })
})

describe('settling a held job: costs and odd cases', () => {
  let job: HeldJob
  beforeEach(async () => { job = await held() })

  it('keeps a held try’s earlier cost in the total', async () => {
    const earlier = await held({ provider_usage: billedImage })
    const { deps, calls } = fixture(async () => ({ usages: [billedImage], image }))
    await settleHeldJob(deps, earlier)
    expect(calls[0]!.args).toMatchObject({ p_cost_usd: 0.069444 })
  })

  it('a job held without anything to look up is refunded with its error, never left running', async () => {
    const bare = { ...job, attempts: [] }
    const lookUp = vi.fn<LookUp>()
    const { deps, calls } = fixture(lookUp)
    await expect(settleHeldJob(deps, bare)).resolves.toBe('refunded')
    expect(lookUp).not.toHaveBeenCalled()
    expect(calls.map((c) => c.fn)).toEqual(['refund_job'])
  })
})

describe('a recovery run', () => {
  it('claims a batch with a lease and tallies each outcome', async () => {
    const { deps, calls } = fixture(async (job) => ({ usages: [], image: job.id === JOB ? image : null }), {
      claim_held_generation_jobs: () => ({ data: [row(), row({ id: '00000000-0000-4000-8000-0000000000ff' })] }),
    })
    const tally = await runHeldRecovery(deps)
    expect(calls[0]).toEqual({ fn: 'claim_held_generation_jobs', args: { p_limit: 10, p_lease: '70 seconds' } })
    expect(tally).toMatchObject({ recovered: 1, left: 1, refunded: 0 })
  })
})
