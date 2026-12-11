import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

import type { ProviderInput } from '@/core/jobs'
import { clientRequestId, clientRequestPrefix, toStored, type ProviderAttempt } from '@/core/jobs/provider-attempt'
import { settleProviderCall, type SettleDeps } from '@/core/jobs/settle-generation'
import { attemptLine } from '@/core/admin/jobs/attempts'

import { createArkImageProvider } from './ark-image-provider'

// X-Client-Request-Id: the key into Ark's own call logs (TLS), so an image Ark made and billed
// but whose answer never reached us can be found again (seedream recovery, 2026-12-09).
const model = 'doubao-seedream-5-5-261028'
const config = { apiKey: 'test-key', model, cnyPerUsd: 6.72, listPrice: null }
const jobId = '3F2504E0-4F89-11D3-9A0C-0305E82C3301'
const input = (overrides: Partial<ProviderInput> = {}): ProviderInput => ({
  prompt: 'private fixture prompt', images: [{ bytes: new Uint8Array([1, 2]), contentType: 'image/jpeg', width: 3000, height: 2000 }],
  photoCount: 1, aspectRatio: '4:3', resolution: '1k', quality: 'medium', params: {}, signal: new AbortController().signal, ...overrides,
})
const png = async () => (await sharp({ create: { width: 4, height: 4, channels: 3, background: 'white' } }).png().toBuffer()).toString('base64')
const answer = async () => Response.json({ model, created: 1, data: [{ b64_json: await png(), size: '1184x880' }], usage: { generated_images: 1, input_images: 1 } })
const header = (init: RequestInit | undefined) => (init?.headers as Record<string, string>)['X-Client-Request-Id']

describe('the client request id', () => {
  it('is sv-<12 hex of the job id>-<attempt>, and nothing for an id that is not a uuid', () => {
    expect(clientRequestPrefix(jobId)).toBe('sv-3f2504e04f89')
    expect(clientRequestId('sv-3f2504e04f89', 2)).toBe('sv-3f2504e04f89-2')
    expect(clientRequestPrefix('fixture')).toBeUndefined()
    expect(clientRequestId(undefined, 1)).toBeUndefined()
    expect(clientRequestId('sv-<script>', 1)).toBeUndefined()
  })

  it('is sent to Ark on every try, a new one per try, and kept in the attempt', async () => {
    const refused = new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ECONNREFUSED' }) })
    const fetcher = vi.fn<typeof globalThis.fetch>().mockRejectedValueOnce(refused).mockImplementation(answer)
    const attempts: ProviderAttempt[] = []
    let n = 0
    await createArkImageProvider({ ...config, fetch: fetcher }, [0]).generate(input({
      clientRequestId: 'sv-3f2504e04f89',
      noteAttempt: (attempt) => { attempt.n = ++n; attempts.push(attempt) },
    }))
    expect(fetcher.mock.calls.map(([, init]) => header(init))).toEqual(['sv-3f2504e04f89-1', 'sv-3f2504e04f89-2'])
    expect(attempts.map((attempt) => attempt.client_request_id)).toEqual(['sv-3f2504e04f89-1', 'sv-3f2504e04f89-2'])
    expect(toStored(attempts)[1]).toMatchObject({ client_request_id: 'sv-3f2504e04f89-2' })
  })

  it('is left out when the caller has none', async () => {
    const fetcher = vi.fn<typeof globalThis.fetch>(answer)
    await createArkImageProvider({ ...config, fetch: fetcher }).generate(input())
    expect(header(fetcher.mock.calls[0]![1])).toBeUndefined()
  })

  it('is random per settlement (never the job id), shared by its tries, and shows in the job drawer', async () => {
    const seen: Array<string | undefined> = []
    const ledger = { id: jobId, source: 'web', alerts: false, store: async () => [], confirm: async () => 'ok', fail: async () => true }
    const deps = { provider: { id: 'line', generate: async (call: ProviderInput) => { seen.push(call.clientRequestId); return { bytes: new Uint8Array(), contentType: 'image/png' } } }, rateLimitRetryWaitsMs: [] } as unknown as SettleDeps
    const call = { prompt: 'p', images: [], aspectRatio: '1:1', resolution: '1k' as const, quality: 'medium' as const, params: {} }
    await settleProviderCall(deps, ledger, call)
    await settleProviderCall(deps, ledger, call)
    expect(seen).toHaveLength(2)
    for (const prefix of seen) expect(prefix).toMatch(/^sv-[0-9a-f]{12}$/)
    expect(seen[0]).not.toBe(clientRequestPrefix(jobId))
    expect(seen[0]).not.toBe(seen[1])
    expect(attemptLine({ n: 1, reason: 'ok', client_request_id: 'sv-3f2504e04f89-1' })).toContain('我方请求号 sv-3f2504e04f89-1')
  })
})
