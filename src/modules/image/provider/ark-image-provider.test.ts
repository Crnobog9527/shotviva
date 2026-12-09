import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

import { jobCostUsd, ProviderError, type ProviderInput } from '@/core/jobs'
import type { ProviderAttempt } from '@/core/jobs/provider-attempt'
import { providerUsage } from '@/core/jobs/provider-usage'
import { ARK_MAX_PIXELS, ARK_MIN_PIXELS } from '@/core/providers/ark'

import { arkRequest, arkSize, createArkImageProvider, isConnectFailure, networkCode } from './ark-image-provider'

const model = 'doubao-seedream-5-5-261028'
// Fixture list price: a real line's is typed in by the admin (ai_providers.list_price).
const listPrice = {
  model,
  outputBands: [{ maxPixels: 2_610_000, cny: 0.13 }, { maxPixels: 4_630_000, cny: 0.23 }],
  inputImageCny: 0.05, source: 'https://example.com/price', asOf: '2026-11-15',
}
const config = { apiKey: 'test-key', model, cnyPerUsd: 6.72, listPrice }
const photo = { bytes: new Uint8Array([1, 2]), contentType: 'image/jpeg', width: 3000, height: 2000 }
const style = { bytes: new Uint8Array([3, 4]), contentType: 'image/webp' }
const input = (overrides: Partial<ProviderInput> = {}): ProviderInput => ({
  prompt: 'private fixture prompt', images: [photo], photoCount: 1, aspectRatio: '4:3', resolution: '1k', quality: 'medium',
  params: {}, signal: new AbortController().signal, ...overrides,
})

async function png(edge = 4) {
  return (await sharp({ create: { width: edge, height: edge, channels: 3, background: 'white' } }).png().toBuffer()).toString('base64')
}

const ok = async (size = '1184x880', usage: unknown = { generated_images: 1, input_images: 1, output_tokens: 4070, total_tokens: 4070 }) =>
  ({ model, created: 1, data: [{ b64_json: await png(), size }], usage })
const fake = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => Response.json(body, { status }))
const sent = (fetch: ReturnType<typeof fake>) => JSON.parse(String(fetch.mock.calls[0]![1]!.body)) as Record<string, unknown>

describe('Ark image requests', () => {
  it('posts JSON to /images/generations with the watermark off and b64 png output', async () => {
    const fetch = fake(await ok())
    await createArkImageProvider({ ...config, fetch }).generate(input())
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe('https://ark.cn-beijing.volces.com/api/v3/images/generations')
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', cache: 'no-store',
      headers: { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' } })
    expect(sent(fetch)).toEqual({
      model, prompt: 'private fixture prompt', image: 'data:image/jpeg;base64,AQI=', size: '1184x880',
      output_format: 'png', response_format: 'b64_json', watermark: false,
    })
  })

  it('sends several images as an array, none for text-only, and never a quality', () => {
    expect(arkRequest(model, input({ images: [photo, style] })).image).toEqual(['data:image/jpeg;base64,AQI=', 'data:image/webp;base64,AwQ='])
    const textOnly = arkRequest(model, input({ images: [], photoCount: 0, aspectRatio: 'original' }))
    expect(textOnly).not.toHaveProperty('image')
    expect(textOnly).not.toHaveProperty('quality')
    expect(textOnly.size).toBe('1024x1024')
  })

  it('passes a transparent background through', () => {
    expect(arkRequest(model, input({ params: { background: 'transparent' } }))).toMatchObject({ background: 'transparent', output_format: 'png' })
    expect(arkRequest(model, input({ params: { background: 'nope' } }))).not.toHaveProperty('background')
  })

  it.each(['1k', '2k'] as const)('keeps every %s size inside Ark’s pixel range', (resolution) => {
    for (const aspectRatio of ['1:1', '16:9', '9:16', '4:5', '3:2', '2:3', '4:3', '3:4']) {
      const { width, height } = arkSize({ resolution, aspectRatio, photoCount: 0, images: [] })
      expect(width * height).toBeGreaterThanOrEqual(ARK_MIN_PIXELS)
      expect(width * height).toBeLessThanOrEqual(ARK_MAX_PIXELS)
    }
  })

  // Evidence for offering the tall poster sizes on Ark: they fit its pixel range as they are.
  it.each(['1k', '2k'] as const)('fits the tall %s poster sizes without raising them', (resolution) => {
    for (const aspectRatio of ['1:2', '1:3']) {
      const { width, height } = arkSize({ resolution, aspectRatio, photoCount: 0, images: [] })
      expect(width * height).toBeGreaterThanOrEqual(ARK_MIN_PIXELS)
      expect(width * height).toBeLessThanOrEqual(ARK_MAX_PIXELS)
    }
  })

  it('follows an extreme original photo ratio without going under the pixel floor', () => {
    const wide = { bytes: new Uint8Array([1]), contentType: 'image/png', width: 9000, height: 1000 }
    const size = arkSize({ resolution: '1k', aspectRatio: 'original', photoCount: 1, images: [wide] })
    expect(size.width * size.height).toBeGreaterThanOrEqual(ARK_MIN_PIXELS)
    expect(size.width).toBeGreaterThan(size.height)
  })

  it('refuses the Max tier before calling Ark', async () => {
    const fetch = fake(await ok())
    await expect(createArkImageProvider({ ...config, fetch }).generate(input({ resolution: '4k' }))).rejects.toMatchObject({ code: 'MODEL_INPUT_UNSUPPORTED' })
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('Ark responses and cost', () => {
  it('returns PNG bytes and the per-image list price in yuan and dollars', async () => {
    const result = await createArkImageProvider({ ...config, fetch: fake(await ok()) }).generate(input())
    expect(result.contentType).toBe('image/png')
    // 1 image ≤ 2.61 M pixels (¥0.13) + 1 input image (¥0.05) = ¥0.18 at 6.72.
    expect(result.usage).toEqual({ generated_images: 1, input_images: 1, list_cost_cny: 0.18, cny_per_usd: 6.72, list_cost_usd: 0.026786 })
    expect(providerUsage.parse(result.usage)).toEqual(result.usage)
    expect(jobCostUsd(result.usage, null)).toBe(0.026786)
    expect(result.usage).not.toHaveProperty('cost')
    expect(result.usage).not.toHaveProperty('output_tokens')
  })

  it('prices a 2k image in the upper band', async () => {
    const result = await createArkImageProvider({ ...config, fetch: fake(await ok('2352x1760', { generated_images: 1, input_images: 3 })) })
      .generate(input({ resolution: '2k', images: [photo, style, style] }))
    // ¥0.23 + 3 × ¥0.05 = ¥0.38.
    expect(result.usage).toMatchObject({ list_cost_cny: 0.38, list_cost_usd: 0.056548 })
  })

  it('records counts but no price for a line without a list price', async () => {
    const result = await createArkImageProvider({ ...config, listPrice: null, fetch: fake(await ok()) }).generate(input())
    expect(result.usage).toEqual({ generated_images: 1, input_images: 1 })
    expect(jobCostUsd(result.usage, null)).toBeNull()
  })

  it.each([
    ['InputImageSensitiveContentDetected.PrivacyInformation', 'content_rejected'],
    ['OutputImageSensitiveContentDetected.DeepFake', 'content_rejected'],
    ['InputTextSensitiveContentDetected', 'content_rejected'],
    ['InputTextRiskDetection', 'content_rejected'],
    ['InvalidParameter', 'failed'],
  ] as const)('maps 400 %s to %s without the vendor message', async (code, kind) => {
    const fetch = fake({ error: { code, message: 'echo: private fixture prompt' } }, 400)
    const error = await createArkImageProvider({ ...config, fetch }).generate(input()).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ProviderError)
    expect(error).toMatchObject({ kind, message: `ark image request failed (HTTP 400 code=${code})`, usage: null })
    expect(String((error as Error).message)).not.toContain('private')
  })

  it.each([
    [429, 'ModelAccountIpmRateLimitExceeded', 'rate_limited'],
    [429, 'AccountQuotaExceeded', 'failed'],
    [403, 'AccountOverdueError', 'failed'],
    [500, 'InternalServiceError', 'failed'],
    [504, 'GatewayTimeout', 'timeout'],
  ] as const)('maps HTTP %i %s to %s', async (status, code, kind) => {
    const error = await createArkImageProvider({ ...config, fetch: fake({ error: { code } }, status) }).generate(input()).catch((e: unknown) => e)
    expect(error).toMatchObject({ kind, message: `ark image request failed (HTTP ${status} code=${code})` })
  })

  it('fails a 200 without an image and keeps the reported counts', async () => {
    const error = await createArkImageProvider({ ...config, fetch: fake({ data: [], usage: { generated_images: 0, input_images: 1 } }) })
      .generate(input()).catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: 'failed', usage: { generated_images: 0, input_images: 1 } })
  })

  it('rejects bytes that are not an image', async () => {
    const body = { data: [{ b64_json: Buffer.from('not an image').toString('base64'), size: '1184x880' }], usage: { generated_images: 1 } }
    await expect(createArkImageProvider({ ...config, fetch: fake(body) }).generate(input())).rejects.toMatchObject({ kind: 'failed' })
  })

  it('turns an abort at the deadline into a timeout', async () => {
    const controller = new AbortController()
    const aborting = vi.fn<typeof fetch>(async () => { controller.abort(); throw new DOMException('aborted', 'AbortError') })
    await expect(createArkImageProvider({ ...config, fetch: aborting }).generate(input({ signal: controller.signal }))).rejects.toMatchObject({ kind: 'timeout' })
  })
})

describe('a fetch that threw', () => {
  it('names the network failure of a fetch that threw, by code only', async () => {
    const reset = vi.fn<typeof fetch>(async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('read ECONNRESET https://x?token=1'), { code: 'ECONNRESET' }) }) })
    await expect(createArkImageProvider({ ...config, fetch: reset }).generate(input())).rejects.toMatchObject({ kind: 'failed', message: 'ark request failed (ECONNRESET)' })
    expect(networkCode(new TypeError('fetch failed'))).toBe('TypeError')
    expect(networkCode(new TypeError('fetch failed', { cause: { code: 'not a code: secret' } }))).toBe('TypeError')
  })
})

describe('connection failures are retried', () => {
  const connectFail = (code: string) => new TypeError('fetch failed', { cause: Object.assign(new Error(`connect ${code}`), { code }) })
  const noWait = [0, 0] as const

  it('retries a connect timeout and succeeds without a second charge path', async () => {
    const body = await ok()
    const fetcher = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(connectFail('UND_ERR_CONNECT_TIMEOUT'))
      .mockResolvedValueOnce(Response.json(body))
    const result = await createArkImageProvider({ ...config, fetch: fetcher }, noWait).generate(input())
    expect(result.contentType).toBe('image/png')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('gives up after the last retry and names the attempts', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => { throw connectFail('UND_ERR_CONNECT_TIMEOUT') })
    await expect(createArkImageProvider({ ...config, fetch: fetcher }, noWait).generate(input())).rejects.toMatchObject({ kind: 'failed', message: 'ark request failed (UND_ERR_CONNECT_TIMEOUT, 3 attempts)' })
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('never retries a failure where the request may have reached Ark', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => { throw connectFail('ECONNRESET') })
    await expect(createArkImageProvider({ ...config, fetch: fetcher }, noWait).generate(input())).rejects.toMatchObject({ kind: 'failed' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('stops waiting at the job deadline', async () => {
    const controller = new AbortController()
    const fetcher = vi.fn<typeof fetch>(async () => { throw connectFail('ECONNREFUSED') })
    const pending = createArkImageProvider({ ...config, fetch: fetcher }, [60_000]).generate(input({ signal: controller.signal }))
    setTimeout(() => controller.abort(), 10)
    await expect(pending).rejects.toMatchObject({ kind: 'timeout' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('knows which codes mean the connection was never made', () => {
    for (const code of ['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']) expect(isConnectFailure(code)).toBe(true)
    for (const code of ['ECONNRESET', 'UND_ERR_SOCKET', 'EHOSTUNREACH', 'ENETUNREACH', 'TypeError', 'unknown']) expect(isConnectFailure(code)).toBe(false)
  })
})

// A body handed out in pieces; `breakAfter` chunks then the connection drops (undici's
// "terminated" with a socket cause), like a relay or a border link cutting a multi-MB answer.
function streamed(chunks: string[], init: { status?: number; headers?: Record<string, string>; breakAfter?: number } = {}) {
  let sent = 0
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (init.breakAfter !== undefined && sent === init.breakAfter) {
        controller.error(new TypeError('terminated', { cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }) }))
        return
      }
      const next = chunks[sent++]
      if (next === undefined) controller.close()
      else controller.enqueue(new TextEncoder().encode(next))
    },
  })
  return new Response(body, { status: init.status ?? 200, headers: init.headers })
}

async function attemptsOf(response: Response | (() => Promise<Response>), signal?: AbortSignal) {
  const attempts: ProviderAttempt[] = []
  const fetcher = vi.fn<typeof fetch>(async () => (typeof response === 'function' ? response() : response))
  const error = await createArkImageProvider({ ...config, fetch: fetcher }, [])
    .generate(input({ noteAttempt: (attempt) => attempts.push(attempt), ...(signal ? { signal } : {}) }))
    .catch((e: unknown) => e)
  return { error, attempts }
}


describe('each attempt says why it failed (2026-12-09)', () => {
  it('records a success: status, bytes, timings, request id, billed', async () => {
    const text = JSON.stringify(await ok())
    const { error, attempts } = await attemptsOf(streamed([text], { headers: {
      'content-type': 'application/json', 'content-length': String(Buffer.byteLength(text)), 'x-request-id': 'req-123', 'x-client-request-id': 'relay_9',
    } }))
    expect(error).not.toBeInstanceOf(Error)
    expect(attempts).toHaveLength(1)
    expect(attempts[0]).toMatchObject({ n: 1, reason: 'ok', status: 200, json: true, data: 1, billed: true,
      bytes: Buffer.byteLength(text), content_length: Buffer.byteLength(text), content_type: 'application/json', request_id: 'req-123,relay_9' })
    expect(attempts[0]!.keys).toEqual(['model', 'created', 'data', 'usage'])
    expect(attempts[0]!.headers_ms).toBeGreaterThanOrEqual(0)
    expect(attempts[0]!.body_ms).toBeGreaterThanOrEqual(0)
  })

  it('truncated_body: the connection drops mid-body', async () => {
    const { error, attempts } = await attemptsOf(streamed(['{"data":[{"b64_json":"iVBOR', 'w0KGgo'], { headers: { 'content-length': '9000000' }, breakAfter: 2 }))
    expect(error).toMatchObject({ kind: 'failed', message: 'ark truncated_body (HTTP 200, 33 of 9000000 bytes, UND_ERR_SOCKET)' })
    expect(attempts[0]).toMatchObject({ reason: 'truncated_body', network: 'UND_ERR_SOCKET', bytes: 33, content_length: 9_000_000 })
  })

  it('truncated_body: fewer bytes than Content-Length, ended cleanly', async () => {
    const { error, attempts } = await attemptsOf(streamed(['{"data":[{"b64'], { headers: { 'content-length': '500' } }))
    expect(error).toMatchObject({ kind: 'failed', message: 'ark truncated_body (HTTP 200, 14 of 500 bytes)' })
    expect(attempts[0]).toMatchObject({ reason: 'truncated_body', json: false, parse_error: 'SyntaxError' })
  })

  it('empty_body: 200 with nothing', async () => {
    const { error, attempts } = await attemptsOf(streamed([]))
    expect(error).toMatchObject({ kind: 'failed', message: 'ark empty_body (HTTP 200, 0 bytes)' })
    expect(attempts[0]).toMatchObject({ reason: 'empty_body', bytes: 0 })
  })

  it('non_json: 200 with a gateway page, the page itself never in the error', async () => {
    const { error, attempts } = await attemptsOf(streamed(['<html>private gateway page</html>'], { headers: { 'content-type': 'text/html' } }))
    expect(error).toMatchObject({ kind: 'failed', message: 'ark non_json (HTTP 200, 33 bytes)' })
    expect(attempts[0]).toMatchObject({ reason: 'non_json', content_type: 'text/html', json: false, parse_error: 'SyntaxError' })
    expect(JSON.stringify(attempts)).not.toContain('private')
  })

  it('empty_data: JSON without an image or a code, keys listed', async () => {
    const { error, attempts } = await attemptsOf(Response.json({ model, created: 1, data: [] }))
    expect((error as Error).message).toMatch(/^ark returned no image \(empty_data, data=0/)
    expect(attempts[0]).toMatchObject({ reason: 'empty_data', json: true, data: 0, keys: ['model', 'created', 'data'] })
  })

  it('takes an image even when another item in data[] carries an error', async () => {
    const { error, attempts } = await attemptsOf(Response.json({ data: [{ error: { code: 'OutputImageSensitiveContentDetected' } }, { b64_json: await png() }] }))
    expect([error instanceof Error, attempts[0]!.reason, attempts[0]!.error_code]).toEqual([false, 'ok', undefined])
  })

  it('content_rejected from a per-image error inside data[]', async () => {
    const { error, attempts } = await attemptsOf(Response.json({ data: [{ error: { code: 'OutputImageSensitiveContentDetected', message: 'x' } }], usage: { generated_images: 0 } }))
    expect(error).toMatchObject({ kind: 'content_rejected' })
    expect(attempts[0]).toMatchObject({ reason: 'content_rejected', error_code: 'OutputImageSensitiveContentDetected' })
  })

})

describe('attempt reasons: statuses, decoding, network and the deadline', () => {
  it.each([
    [429, { error: { code: 'ModelAccountIpmRateLimitExceeded' } }, 'rate_limited', 'rate_limited'],
    [504, '<html>gateway</html>', 'gateway_timeout', 'timeout'],
    [408, { error: { code: 'RequestTimeout' } }, 'gateway_timeout', 'timeout'],
    [502, { error: { code: 'RelayUpstream_ECONNRESET' } }, 'http_5xx', 'failed'],
    [400, { error: { code: 'InvalidParameter' } }, 'http_4xx', 'failed'],
    [200, { error: { code: 'SomethingOdd' } }, 'provider_error', 'failed'],
  ] as const)('HTTP %i → %s', async (status, body, reason, kind) => {
    const response = typeof body === 'string' ? new Response(body, { status }) : Response.json(body, { status })
    const { error, attempts } = await attemptsOf(response)
    expect(error).toMatchObject({ kind })
    expect(attempts[0]).toMatchObject({ reason, status })
  })

  it('unusable_image', async () => {
    const { attempts } = await attemptsOf(Response.json({ data: [{ b64_json: Buffer.from('nope').toString('base64') }], usage: { generated_images: 1 } }))
    expect(attempts[0]).toMatchObject({ reason: 'unusable_image', billed: true })
  })

  it('network_<code>: a connection that failed, each retry its own attempt', async () => {
    const attempts: ProviderAttempt[] = []
    const connect = new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'UND_ERR_CONNECT_TIMEOUT' }) })
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(connect).mockResolvedValueOnce(Response.json(await ok()))
    await createArkImageProvider({ ...config, fetch: fetcher }, [0]).generate(input({ noteAttempt: (attempt) => attempts.push(attempt) }))
    expect(attempts.map((attempt) => [attempt.n, attempt.reason, attempt.network])).toEqual([[1, 'network', 'UND_ERR_CONNECT_TIMEOUT'], [2, 'ok', undefined]])
  })

  it('deadline_in_body: the deadline stops a body still arriving, bytes so far kept', async () => {
    const controller = new AbortController()
    const response = () => {
      const body = new ReadableStream<Uint8Array>({
        start(stream) {
          stream.enqueue(new TextEncoder().encode('{"data":'))
          controller.signal.addEventListener('abort', () => stream.error(new DOMException('aborted', 'AbortError')))
        },
      })
      setTimeout(() => controller.abort(), 5)
      return Promise.resolve(new Response(body, { status: 200 }))
    }
    const { error, attempts } = await attemptsOf(response, controller.signal)
    expect(error).toMatchObject({ kind: 'timeout' })
    expect(attempts[0]).toMatchObject({ reason: 'deadline_in_body', bytes: 8, status: 200 })
  })

  it('deadline_no_headers: aborted before any response', async () => {
    const controller = new AbortController()
    const { error, attempts } = await attemptsOf(() => { controller.abort(); return Promise.reject(new DOMException('aborted', 'AbortError')) }, controller.signal)
    expect(error).toMatchObject({ kind: 'timeout' })
    expect(attempts[0]).toMatchObject({ reason: 'deadline_no_headers' })
    expect(attempts[0]!.headers_ms).toBeUndefined()
  })
})
