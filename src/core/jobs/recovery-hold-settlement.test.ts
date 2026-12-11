import { describe, expect, it, vi } from 'vitest'

import { ProviderError, type GenerationProvider, type ProviderInput } from './provider'
import type { ProviderAttempt, StoredAttempt } from './provider-attempt'
import { settleGeneration, settleProviderCall, type SettleDeps, type SettleLedger } from './settle-generation'
import type { Job } from './job-schema'
import type { JobCost } from './settlement'

// Seedream recovery D: a provider failure Ark may have billed is held (refund deferred) on a ledger
// that can hold; every other failure, and every hold that does not happen, refunds at once.

const call: Omit<ProviderInput, 'signal'> = {
  prompt: 'private fixture prompt', images: [{ bytes: new Uint8Array(10), contentType: 'image/jpeg' }],
  aspectRatio: '1:1', resolution: '2k', quality: 'medium', params: {},
}

// An Ark answer cut off on its way back (maybe billed), carrying our client request id.
const lostAnswer: GenerationProvider['generate'] = async (input) => {
  const attempt: ProviderAttempt = { n: 1, started_at: Date.now(), status: 200, bytes: 10 }
  input.noteAttempt?.(attempt)
  attempt.client_request_id = 'sv-a1b2c3d4e5f6-1'
  attempt.reason = 'truncated_body'
  throw new ProviderError('failed', 'ark truncated_body', { transient: true })
}

function fixture(generate: GenerationProvider['generate'], hold?: SettleLedger<string>['hold']) {
  const fail = vi.fn<(code: string, cost: JobCost) => Promise<boolean>>(async () => true)
  const ledger: SettleLedger<string> = {
    id: '01234567-89ab-4000-8000-000000000001', source: 'web', alerts: false, store: async () => [], confirm: async () => 'succeeded', fail, ...(hold ? { hold } : {}),
  }
  const deps = { provider: { id: 'ark/seedream', generate }, providerTimeoutMs: 1_000, rateLimitRetryWaitsMs: [],
    transientRetry: { tries: 0, minLeftMs: 0, jitterMs: [0, 0] } } as unknown as SettleDeps
  return { run: () => settleProviderCall(deps, ledger, call), fail }
}

describe('holding a possibly billed failure for recovery', () => {
  it('holds instead of refunding: the job comes back still running and fail never runs', async () => {
    const hold = vi.fn<(code: string, attempts: StoredAttempt[], cost: JobCost) => Promise<string | null>>(async () => 'running')
    const { run, fail } = fixture(lostAnswer, hold)
    await expect(run()).resolves.toBe('running')
    expect(fail).not.toHaveBeenCalled()
    expect(hold).toHaveBeenCalledTimes(1)
    expect(hold).toHaveBeenCalledWith('PROVIDER_FAILED', [expect.objectContaining({ client_request_id: 'sv-a1b2c3d4e5f6-1', maybe_billed: true })], expect.anything())
  })

  it('refunds at once when the hold is refused, fails, or the ledger cannot hold', async () => {
    for (const hold of [async () => null, async () => { throw new Error('db down') }, undefined]) {
      const { run, fail } = fixture(lostAnswer, hold)
      await expect(run()).rejects.toMatchObject({ code: 'GENERATION_FAILED', refunded: true })
      expect(fail).toHaveBeenCalledTimes(1)
    }
  })

  it('never holds a failure Ark did not bill, or one without our client id', async () => {
    const hold = vi.fn(async () => 'running')
    const refused = fixture(async (input) => {
      input.noteAttempt?.({ n: 1, started_at: Date.now(), status: 400, client_request_id: 'sv-a1b2c3d4e5f6-1', reason: 'http_4xx' })
      throw new ProviderError('failed', 'ark 400')
    }, hold)
    await expect(refused.run()).rejects.toMatchObject({ refunded: true })
    const anonymous = fixture(async (input) => {
      input.noteAttempt?.({ n: 1, started_at: Date.now(), status: 200, reason: 'truncated_body' })
      throw new ProviderError('failed', 'cut off')
    }, hold)
    await expect(anonymous.run()).rejects.toMatchObject({ refunded: true })
    expect(hold).not.toHaveBeenCalled()
  })

  it('never holds a failure after the image arrived (storing or confirming it)', async () => {
    const hold = vi.fn(async () => 'running')
    const fail = vi.fn(async () => true)
    const ledger: SettleLedger<string> = { id: '01234567-89ab-4000-8000-000000000001', source: 'web', alerts: false, hold, fail,
      store: async () => { throw new Error('r2 down') }, confirm: async () => 'succeeded' }
    const generate: GenerationProvider['generate'] = async (input) => {
      input.noteAttempt?.({ n: 1, started_at: Date.now(), reason: 'ok', status: 200, client_request_id: 'sv-a1b2c3d4e5f6-1' })
      return { bytes: new Uint8Array(), contentType: 'image/png' }
    }
    const deps = { provider: { id: 'ark', generate }, providerTimeoutMs: 1_000, rateLimitRetryWaitsMs: [] } as unknown as SettleDeps
    await expect(settleProviderCall(deps, ledger, call)).rejects.toMatchObject({ refunded: true })
    expect(hold).not.toHaveBeenCalled()
    expect(fail).toHaveBeenCalledTimes(1)
  })
})

describe('what a user’s held job remembers for the look-up', () => {
  it.each([1, 2])('records the %i image(s) the call sent: the log does not say', async (sent) => {
    const rpc = vi.fn(async () => ({ data: true, error: null }))
    const update = () => ({ eq: () => ({ abortSignal: async () => ({ error: null }) }) })
    const deps = { db: { rpc, from: () => ({ update }) }, provider: { id: 'ark/seedream', generate: lostAnswer }, providerTimeoutMs: 1_000,
      rateLimitRetryWaitsMs: [], transientRetry: { tries: 0, minLeftMs: 0, jitterMs: [0, 0] } } as unknown as SettleDeps
    const job = { id: '01234567-89ab-4000-8000-000000000001', source: 'web', createdAt: new Date() } as Job
    const images = Array.from({ length: sent }, () => call.images[0]!)
    await settleGeneration(deps, job, { ...call, images }, 'outputs/u/j.png', { recoverable: true })
    expect(rpc).toHaveBeenCalledWith('hold_generation_job', expect.objectContaining({ p_recovery: expect.objectContaining({ input_images: sent }) }))
  })
})
