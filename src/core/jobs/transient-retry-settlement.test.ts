import { describe, expect, it, vi } from 'vitest'

import { ProviderError, type GenerationProvider, type ProviderInput, type ProviderUsage } from './provider'
import { settleProviderCall, TRANSIENT_RETRY, type SettleDeps } from './settle-generation'
import type { JobCost } from './settlement'
import { billed, totalUsage } from './usage-total'

const call: Omit<ProviderInput, 'signal'> = { prompt: 'p', images: [], aspectRatio: '1:1', resolution: '2k', quality: 'medium', params: {} }
const image = { bytes: new Uint8Array(), contentType: 'image/png' as const }
const ark = (cny: number, usd: number): ProviderUsage => ({ generated_images: 1, input_images: 2, list_cost_cny: cny, cny_per_usd: 6.72, list_cost_usd: usd })
const cut = (usage: ProviderUsage | null = null) => new ProviderError('failed', 'ark truncated_body', { transient: true, usage })

function fixture(generate: GenerationProvider['generate'], opts: { timeoutMs?: number; minLeftMs?: number } = {}) {
  const fail = vi.fn<(code: string, cost: JobCost) => Promise<boolean>>(async () => true)
  const confirm = vi.fn(async (_stored: string[], cost: JobCost) => cost)
  const ledger = { id: 'job', source: 'web', alerts: false, store: async () => [], confirm, fail }
  const deps = {
    provider: { id: 'line/seedream', generate: vi.fn(generate) }, providerTimeoutMs: opts.timeoutMs ?? 1_000, rateLimitRetryWaitsMs: [1],
    transientRetry: { tries: 1, minLeftMs: opts.minLeftMs ?? 0, jitterMs: [1, 2] },
  } as unknown as SettleDeps
  return { run: () => settleProviderCall(deps, ledger, call), fail, confirm, generate: deps.provider.generate as ReturnType<typeof vi.fn> }
}

describe('one automatic retry after a passing fault (2026-12-09)', () => {
  it('defaults: one retry, only with 100 s left', () => {
    expect(TRANSIENT_RETRY).toMatchObject({ tries: 1, minLeftMs: 100_000 })
  })

  it('retries once and settles the image; never refunds', async () => {
    let n = 0
    const { run, fail, confirm, generate } = fixture(async () => { if (n++ === 0) throw cut(); return image })
    await expect(run()).resolves.toBeDefined()
    expect(generate).toHaveBeenCalledTimes(2)
    expect(fail).not.toHaveBeenCalled()
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('a billed try that failed counts in the cost of the one that succeeded', async () => {
    let n = 0
    const { run, confirm } = fixture(async () => {
      if (n++ === 0) throw cut(ark(0.33, 0.049107))
      return { ...image, usage: ark(0.33, 0.049107) }
    })
    await run()
    const cost = confirm.mock.calls[0]![1]
    expect(cost.usage).toMatchObject({ generated_images: 2, input_images: 4, list_cost_cny: 0.66, list_cost_usd: 0.098214, cny_per_usd: 6.72 })
    expect(cost.costUsd).toBe(0.098214)
  })

  it('refunds exactly once when the retry fails too, with both billed tries in the cost', async () => {
    const { run, fail, generate } = fixture(async () => { throw cut(ark(0.33, 0.049107)) })
    await expect(run()).rejects.toMatchObject({ code: 'GENERATION_FAILED', refunded: true })
    expect(generate).toHaveBeenCalledTimes(2)
    expect(fail).toHaveBeenCalledTimes(1)
    expect(fail.mock.calls[0]![1].costUsd).toBe(0.098214)
  })

  it('an unbilled failed try adds nothing', async () => {
    let n = 0
    const { run, confirm } = fixture(async () => {
      if (n++ === 0) throw cut({ generated_images: 0, input_images: 2 })
      return { ...image, usage: ark(0.33, 0.049107) }
    })
    await run()
    expect(confirm.mock.calls[0]![1].costUsd).toBe(0.049107)
  })

})

describe('what is never retried, and the limits', () => {
  it.each([
    ['a refusal', new ProviderError('content_rejected', 'x')],
    ['a 4xx', new ProviderError('failed', 'HTTP 400', { transient: false })],
    ['a plain failure', new ProviderError('failed', 'no image')],
  ])('never retries %s', async (_label, error) => {
    const { run, generate, fail } = fixture(async () => { throw error })
    await expect(run()).rejects.toBeDefined()
    expect(generate).toHaveBeenCalledTimes(1)
    expect(fail).toHaveBeenCalledTimes(1)
  })

  it('does not retry when too little of the deadline is left', async () => {
    const { run, generate, fail } = fixture(async () => { throw cut() }, { timeoutMs: 1_000, minLeftMs: 5_000 })
    await expect(run()).rejects.toMatchObject({ refunded: true })
    expect(generate).toHaveBeenCalledTimes(1)
    expect(fail).toHaveBeenCalledWith('PROVIDER_FAILED', expect.anything())
  })

  it('the deadline still wins over a retry in progress, refunded once as a timeout', async () => {
    let n = 0
    const { run, fail } = fixture(async () => { if (n++ === 0) throw cut(); return new Promise(() => {}) }, { timeoutMs: 30 })
    await expect(run()).rejects.toMatchObject({ refunded: true })
    expect(fail).toHaveBeenCalledTimes(1)
    expect(fail).toHaveBeenCalledWith('PROVIDER_TIMEOUT', expect.anything())
  })

  it('a 429 is still retried on its own budget', async () => {
    let n = 0
    const { run, generate } = fixture(async () => {
      n++
      if (n === 1) throw new ProviderError('rate_limited', '429')
      if (n === 2) throw cut()
      return image
    })
    await expect(run()).resolves.toBeDefined()
    expect(generate).toHaveBeenCalledTimes(3)
  })
})

describe('usage over several tries', () => {
  it('knows a billed try', () => {
    expect(billed(ark(0.33, 0.05))).toBe(true)
    expect(billed({ generated_images: 0, input_images: 2 })).toBe(false)
    expect(billed(null)).toBe(false)
  })

  it('keeps a single usage as it is', () => {
    expect(totalUsage([], ark(0.33, 0.05))).toEqual(ark(0.33, 0.05))
    expect(totalUsage([{ generated_images: 0 }], null)).toBeNull()
    expect(totalUsage([ark(0.33, 0.05)], null)).toEqual(ark(0.33, 0.05))
  })
})
