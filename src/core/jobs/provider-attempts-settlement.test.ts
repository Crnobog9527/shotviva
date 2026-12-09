import { describe, expect, it, vi } from 'vitest'

import { closeAtDeadline, toStored, type ProviderAttempt } from './provider-attempt'
import { ProviderError, type GenerationProvider, type ProviderInput } from './provider'
import { settleProviderCall, type SettleDeps } from './settle-generation'
import type { JobCost } from './settlement'

const call: Omit<ProviderInput, 'signal'> = {
  prompt: 'private fixture prompt', images: [{ bytes: new Uint8Array(1234), contentType: 'image/jpeg' }, { bytes: new Uint8Array(99), contentType: 'image/png' }],
  aspectRatio: '1:1', resolution: '2k', quality: 'medium', params: {},
}
const image = { bytes: new Uint8Array(), contentType: 'image/png' as const }

function fixture(generate: GenerationProvider['generate'], timeoutMs = 1_000) {
  const noteAttempts = vi.fn(async () => {})
  const fail = vi.fn<(code: string, cost: JobCost) => Promise<boolean>>(async () => true)
  const ledger = { id: 'fixture', source: 'web', alerts: false, store: async () => [], confirm: async (_stored: string[], cost: JobCost) => cost, fail, noteAttempts }
  const deps = { provider: { id: 'line-1/model-x', generate }, providerTimeoutMs: timeoutMs, rateLimitRetryWaitsMs: [] } as unknown as SettleDeps
  return { run: () => settleProviderCall(deps, ledger, call), noteAttempts, fail }
}

describe('provider attempts are kept with the job (2026-12-09)', () => {
  it('stores the adapter’s attempts after a refund, numbered, without the start time', async () => {
    const { run, noteAttempts, fail } = fixture(async (input) => {
      const attempt: ProviderAttempt = { n: 9, started_at: Date.now(), status: 200, bytes: 33, content_length: 9_000_000 }
      input.noteAttempt?.(attempt)
      attempt.reason = 'truncated_body'
      attempt.network = 'UND_ERR_SOCKET'
      throw new ProviderError('failed', 'ark truncated_body')
    })
    await expect(run()).rejects.toMatchObject({ code: 'GENERATION_FAILED', refunded: true })
    expect(fail).toHaveBeenCalledTimes(1)
    expect(fail).toHaveBeenCalledWith('PROVIDER_FAILED', expect.anything())
    expect(noteAttempts).toHaveBeenCalledWith([{ n: 1, reason: 'truncated_body', network: 'UND_ERR_SOCKET', status: 200, bytes: 33, content_length: 9_000_000, maybe_billed: true }])
    expect(fail.mock.invocationCallOrder[0]!).toBeLessThan(noteAttempts.mock.invocationCallOrder[0]!)
  })

  it('closes an attempt the deadline caught mid-body as deadline_in_body', async () => {
    const { run, noteAttempts, fail } = fixture((input) => {
      input.noteAttempt?.({ n: 1, started_at: Date.now(), headers_ms: 3, status: 200, bytes: 1000 })
      return new Promise(() => {})
    }, 20)
    await expect(run()).rejects.toMatchObject({ code: 'GENERATION_FAILED' })
    expect(fail).toHaveBeenCalledWith('PROVIDER_TIMEOUT', expect.anything())
    expect(noteAttempts).toHaveBeenCalledWith([expect.objectContaining({ reason: 'deadline_in_body', headers_ms: 3, bytes: 1000 })])
  })

  it('builds one record for an adapter that reports none', async () => {
    const { run, noteAttempts } = fixture(() => new Promise(() => {}), 20)
    await expect(run()).rejects.toBeDefined()
    expect(noteAttempts).toHaveBeenCalledWith([expect.objectContaining({ n: 1, reason: 'deadline' })])
    const other = fixture(async () => { throw new ProviderError('content_rejected', 'no') })
    await expect(other.run()).rejects.toMatchObject({ code: 'CONTENT_REJECTED' })
    expect(other.noteAttempts).toHaveBeenCalledWith([expect.objectContaining({ reason: 'content_rejected' })])
  })

  it('stores a success’s attempts too, after confirming', async () => {
    const { run, noteAttempts, fail } = fixture(async (input) => {
      input.noteAttempt?.({ n: 1, started_at: Date.now(), reason: 'ok', headers_ms: 90_000.4, body_ms: 140_000.6, status: 200 })
      return image
    })
    await run()
    expect(fail).not.toHaveBeenCalled()
    expect(noteAttempts).toHaveBeenCalledWith([{ n: 1, reason: 'ok', headers_ms: 90_000, body_ms: 140_001, status: 200 }])
  })

  it('a failing note never changes the settlement', async () => {
    const { run, noteAttempts, fail } = fixture(async () => { throw new ProviderError('failed', 'x') })
    noteAttempts.mockRejectedValueOnce(new Error('db down'))
    await expect(run()).rejects.toMatchObject({ code: 'GENERATION_FAILED', refunded: true })
    expect(fail).toHaveBeenCalledTimes(1)
  })
})

describe('attempts beyond a provider failure (control review)', () => {
  it('keeps the attempts when the image came back but could not be stored', async () => {
    const noteAttempts = vi.fn(async () => {})
    const ledger = { id: 'job', source: 'web', alerts: false, store: async () => { throw new Error('r2 down') }, confirm: async () => null,
      fail: vi.fn(async () => true), noteAttempts }
    const generate = async (input: ProviderInput) => {
      input.noteAttempt?.({ n: 1, started_at: Date.now(), reason: 'ok', status: 200, billed: true })
      return image
    }
    const deps = { provider: { id: 'p', generate }, providerTimeoutMs: 1_000, rateLimitRetryWaitsMs: [] } as unknown as SettleDeps
    await expect(settleProviderCall(deps, ledger, call)).rejects.toMatchObject({ refunded: true })
    expect(ledger.fail).toHaveBeenCalledWith('OUTPUT_WRITE_FAILED', expect.anything())
    expect(noteAttempts).toHaveBeenCalledWith([expect.objectContaining({ reason: 'ok', billed: true })])
  })

  it('says the deadline ended a job that was waiting out a 429', async () => {
    const noteAttempts = vi.fn(async () => {})
    const ledger = { id: 'job', source: 'web', alerts: false, store: async () => [], confirm: async () => null, fail: vi.fn(async () => true), noteAttempts }
    const generate = async (input: ProviderInput) => {
      input.noteAttempt?.({ n: 1, started_at: Date.now(), reason: 'rate_limited', status: 429 })
      throw new ProviderError('rate_limited', '429')
    }
    const deps = { provider: { id: 'p', generate }, providerTimeoutMs: 20, rateLimitRetryWaitsMs: [60_000] } as unknown as SettleDeps
    await expect(settleProviderCall(deps, ledger, call)).rejects.toBeDefined()
    expect(ledger.fail).toHaveBeenCalledWith('PROVIDER_TIMEOUT', expect.anything())
    expect(noteAttempts).toHaveBeenCalledWith([expect.objectContaining({ n: 1, reason: 'rate_limited' }), expect.objectContaining({ n: 2, reason: 'deadline' })])
  })
})

describe('stored attempts', () => {
  it('keeps the last ten and marks the ones the vendor may have billed', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ n: i + 1, started_at: 0, reason: 'http_5xx' as const }))
    expect(toStored(many).map((attempt) => attempt.n)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    const marks = toStored([
      { n: 1, started_at: 0, reason: 'network', network: 'UND_ERR_CONNECT_TIMEOUT' },
      { n: 2, started_at: 0, reason: 'network', network: 'ECONNRESET' },
      { n: 3, started_at: 0, reason: 'gateway_timeout' },
      { n: 4, started_at: 0, reason: 'content_rejected' },
      { n: 5, started_at: 0, reason: 'truncated_body', billed: true },
      { n: 6, started_at: 0, reason: 'http_5xx', status: 502 },
      { n: 7, started_at: 0, reason: 'http_4xx', status: 400 },
    ]).map((attempt) => attempt.maybe_billed ?? false)
    expect(marks).toEqual([false, true, true, false, false, true, false])
  })

  it('closes open attempts by phase and drops what does not validate', () => {
    expect(closeAtDeadline({ n: 1, started_at: 0 }, 50)).toMatchObject({ reason: 'deadline_no_headers' })
    expect(closeAtDeadline({ n: 1, started_at: 0, headers_ms: 10 }, 50)).toMatchObject({ reason: 'deadline_in_body', body_ms: 50 })
    expect(toStored([{ n: 1, started_at: 0, reason: 'ok', content_type: 'x'.repeat(500) }])).toEqual([{ n: 1, reason: 'ok' }])
  })
})
