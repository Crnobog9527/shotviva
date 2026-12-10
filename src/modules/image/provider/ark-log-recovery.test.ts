import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

import { arkLogRecords, type ArkLogRecord } from '@/core/volc/tls-search'

import { allRefused, billedCalls, recoveredImage } from './ark-log-recovery'

const line = {
  model: 'doubao-seedream-5-5-251201', cnyPerUsd: 7.2,
  listPrice: { model: 'doubao-seedream-5-5-251201', outputBands: [{ maxPixels: null, cny: 0.25 }], inputImageCny: 0, source: 'test', asOf: '2026-12-09' },
}
const shape = { resolution: '2k' as const, aspectRatio: '1:1' }
const record = (over: Partial<ArkLogRecord> = {}): ArkLogRecord => ({
  clientId: 'sv-a1b2c3d4e5f6-1', endpointId: null, modelName: null, statusCode: 200, errorCode: null,
  output: { model: 'doubao-seedream-5-5-251201', data: [{ url: 'https://ark-content-generation-cn-beijing.tos-cn-beijing.volces.com/a.png', size: '2048x2048' }], usage: { generated_images: 1 } },
  ...over,
})

describe('billed calls from Ark’s log', () => {
  it('prices an answered call of the job’s model like a live answer', () => {
    expect(billedCalls([record()], line, shape)).toEqual([{
      clientId: 'sv-a1b2c3d4e5f6-1', url: expect.stringContaining('volces.com'),
      usage: { generated_images: 1, input_images: 0, list_cost_cny: 0.25, cny_per_usd: 7.2, list_cost_usd: 0.034722 },
    }])
  })

  it('matches the model by endpoint, model name or the answer’s model, and nothing else', () => {
    const other = { model: 'gpt-image-2', data: [{ url: 'https://x.volces.com/a.png' }], usage: { generated_images: 1 } }
    expect(billedCalls([record({ output: other })], line, shape)).toEqual([])
    expect(billedCalls([record({ output: other, endpointId: 'doubao-seedream-5-5-251201' })], line, shape)).toHaveLength(1)
    expect(billedCalls([record({ output: other, modelName: 'doubao-seedream-5-5-251201' })], line, shape)).toHaveLength(1)
  })

  // Real shape (2026-12-10): the logged answer has no usage and an empty model name.
  it('reads the image from a real log record: no usage, empty model in the answer', () => {
    const extra = JSON.stringify({ headers: { 'x-client-request-id': 'sv-a1b2c3d4e5f6-1' }, status: { status_code: 200 } })
    const output = JSON.stringify({ model: '', created: 0, data: [{ url: 'https://x.volces.com/a.png?sig=x', size: '880x1184' }] })
    const records = arkLogRecords({ Logs: [{ extra, output, model_name: line.model, endpoint_id: 'ep-m-test' }] }, 'sv-a1b2c3d4e5f6-1')
    expect(billedCalls(records, line, shape)).toMatchObject([
      { url: 'https://x.volces.com/a.png?sig=x', usage: { generated_images: 1, list_cost_cny: 0.25 } },
    ])
  })

  it('leaves out calls Ark refused or failed: they billed nothing', () => {
    const refused = record({ statusCode: 400, errorCode: 'OutputImageSensitiveContentDetected', output: { error: { code: 'x' } } })
    const empty = record({ output: { model: line.model, data: [], usage: { generated_images: 0 } } })
    expect(billedCalls([refused, empty], line, shape)).toEqual([])
  })
})

describe('the recovered image', () => {
  const png = async () => new Uint8Array(await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer())

  it('downloads from the first link that works, never from another host', async () => {
    const bytes = await png()
    const fetcher = vi.fn<typeof fetch>(async (url) => String(url).includes('/b.png') ? new Response(bytes, { headers: { 'content-length': String(bytes.length) } }) : new Response(null, { status: 403 }))
    const calls = [
      { clientId: 'sv-a1b2c3d4e5f6-1', usage: null, url: 'https://evil.example.com/a.png' },
      { clientId: 'sv-a1b2c3d4e5f6-2', usage: null, url: 'https://ark-content-generation-cn-beijing.tos-cn-beijing.volces.com/a.png' },
      { clientId: 'sv-a1b2c3d4e5f6-3', usage: null, url: 'https://ark-content-generation-cn-beijing.tos-cn-beijing.volces.com/b.png' },
    ]
    const image = await recoveredImage(calls, shape, { fetch: fetcher, signal: new AbortController().signal, waits: [0, 0, 0] })
    expect(image?.clientId).toBe('sv-a1b2c3d4e5f6-3')
    expect(fetcher.mock.calls.every(([url]) => String(url).includes('volces.com'))).toBe(true)
  })

  it('is null when no link can be fetched', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 404 }))
    const calls = [{ clientId: 'sv-a1b2c3d4e5f6-1', usage: null, url: 'https://ark-content-generation-cn-beijing.tos-cn-beijing.volces.com/a.png' }]
    await expect(recoveredImage(calls, shape, { fetch: fetcher, signal: new AbortController().signal, waits: [0, 0, 0] })).resolves.toBeNull()
  })
})

describe('calls Ark refused', () => {
  it('is refused only when every call is in the log and each record is an error', () => {
    const refusedRecord = record({ statusCode: 400, errorCode: 'OutputImageSensitiveContentDetected', output: null })
    expect(allRefused([refusedRecord], ['sv-a1b2c3d4e5f6-1'])).toBe(true)
    expect(allRefused([refusedRecord], ['sv-a1b2c3d4e5f6-1', 'sv-a1b2c3d4e5f6-2'])).toBe(false)
    expect(allRefused([refusedRecord, record()], ['sv-a1b2c3d4e5f6-1'])).toBe(false)
    expect(allRefused([record({ statusCode: null, output: null })], ['sv-a1b2c3d4e5f6-1'])).toBe(false)
  })
})
