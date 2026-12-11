import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

import type { ProviderInput } from '@/core/jobs'
import type { ProviderAttempt } from '@/core/jobs/provider-attempt'

import { allowedImageUrl } from './ark-download'
import { createArkImageProvider } from './ark-image-provider'

// Ark's response_format url (seedream-failures 2026-12-09) and which failures settlement may retry.
const model = 'doubao-seedream-5-5-261028'
const config = { apiKey: 'test-key', model, cnyPerUsd: 6.72, listPrice: null }
const input = (overrides: Partial<ProviderInput> = {}): ProviderInput => ({
  prompt: 'private fixture prompt', images: [{ bytes: new Uint8Array([1, 2]), contentType: 'image/jpeg', width: 3000, height: 2000 }],
  photoCount: 1, aspectRatio: '4:3', resolution: '1k', quality: 'medium', params: {}, signal: new AbortController().signal, ...overrides,
})

async function png(edge = 4) {
  return (await sharp({ create: { width: edge, height: edge, channels: 3, background: 'white' } }).png().toBuffer()).toString('base64')
}

it('accepts image links on Volcano Engine hosts only, https only', () => {
  expect(allowedImageUrl('https://ark-content-generation-v2-cn-beijing.tos-cn-beijing.volces.com/a.png?sig=1')).not.toBeNull()
  expect(allowedImageUrl('https://x.volccdn.com/a.png')).not.toBeNull()
  expect(allowedImageUrl('http://x.volces.com/a.png')).toBeNull()
  expect(allowedImageUrl('https://volces.com.evil.example/a.png')).toBeNull()
  expect(allowedImageUrl('not a url')).toBeNull()
})

const link = 'https://ark-content-generation-v2-cn-beijing.tos-cn-beijing.volces.com/x/out.png?X-Tos-Signature=secret'
const answer = { model, created: 1, data: [{ url: link, size: '1184x880' }], usage: { generated_images: 1, input_images: 1 } }

function router(downloads: Array<(init?: RequestInit) => Response | Promise<Response>>) {
  const calls: Array<{ url: string; range?: string }> = []
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/images/generations')) return Response.json(answer)
    calls.push({ url: String(url), range: (init?.headers as Record<string, string> | undefined)?.Range })
    const next = downloads.shift()
    if (!next) throw new Error('no more downloads')
    return next(init)
  })
  return { fetcher, calls }
}

const run = async (fetcher: typeof fetch) => {
  const attempts: ProviderAttempt[] = []
  const result = await createArkImageProvider({ ...config, fetch: fetcher, downloadWaitsMs: [0, 0, 0] }, [])
    .generate(input({ noteAttempt: (attempt) => attempts.push(attempt) })).catch((e: unknown) => e)
  return { result, attempts }
}

describe('the image by link, downloaded with resume (response_format url)', () => {
  it('downloads the image and records the download', async () => {
    const image = Buffer.from(await png(), 'base64')
    const { fetcher, calls } = router([() => new Response(image, { headers: { 'content-length': String(image.length) } })])
    const { result, attempts } = await run(fetcher)
    expect(result).toMatchObject({ contentType: 'image/png', usage: { generated_images: 1 } })
    expect(calls).toEqual([{ url: link, range: undefined }])
    expect(attempts[0]).toMatchObject({ reason: 'ok', billed: true, download_tries: 1, download_bytes: image.length })
    expect(JSON.stringify(attempts)).not.toContain('secret')
  })

  it('resumes a cut download with Range instead of generating again', async () => {
    const image = Buffer.from(await png(), 'base64')
    const half = Math.floor(image.length / 2)
    let pulls = 0
    const cut = () => new Response(new ReadableStream<Uint8Array>({
      pull(stream) {
        if (pulls++ === 0) stream.enqueue(image.subarray(0, half))
        else stream.error(new TypeError('terminated', { cause: Object.assign(new Error('x'), { code: 'ECONNRESET' }) }))
      },
    }), { headers: { 'content-length': String(image.length) } })
    const rest = () => new Response(image.subarray(half), { status: 206, headers: { 'content-range': `bytes ${half}-${image.length - 1}/${image.length}` } })
    const { fetcher, calls } = router([cut, rest])
    const { result, attempts } = await run(fetcher)
    expect(result).toMatchObject({ contentType: 'image/png' })
    expect(calls.map((call) => call.range)).toEqual([undefined, `bytes=${half}-`])
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/images/generations'))).toHaveLength(1)
    expect(attempts[0]).toMatchObject({ reason: 'ok', download_tries: 2, download_bytes: image.length })
  })

  it('drops a 206 that starts at the wrong byte and starts over, never appending it', async () => {
    const image = Buffer.from(await png(), 'base64')
    const half = Math.floor(image.length / 2)
    let pulls = 0
    const cut = () => new Response(new ReadableStream<Uint8Array>({
      pull(stream) {
        if (pulls++ === 0) stream.enqueue(image.subarray(0, half))
        else stream.error(new TypeError('terminated'))
      },
    }), { headers: { 'content-length': String(image.length) } })
    const wrong = () => new Response(image.subarray(0), { status: 206, headers: { 'content-range': `bytes 0-${image.length - 1}/${image.length}` } })
    const whole = () => new Response(image, { headers: { 'content-length': String(image.length) } })
    const { fetcher, calls } = router([cut, wrong, whole])
    const { result, attempts } = await run(fetcher)
    expect(result).toMatchObject({ contentType: 'image/png' })
    expect(calls.map((call) => call.range)).toEqual([undefined, `bytes=${half}-`, undefined])
    expect(attempts[0]).toMatchObject({ reason: 'ok', download_tries: 3, download_bytes: image.length })
  })
})

describe('the download time in the attempt', () => {
  it('times the download alone, not the generation before it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const image = Buffer.from(await png(), 'base64')
      const { fetcher } = router([() => {
        vi.setSystemTime(Date.now() + 4_000)
        return new Response(image, { headers: { 'content-length': String(image.length) } })
      }])
      const slow: typeof fetch = async (url, init) => {
        if (String(url).endsWith('/images/generations')) vi.setSystemTime(Date.now() + 70_000)
        return fetcher(url, init)
      }
      const { attempts } = await run(slow)
      expect(attempts[0]?.body_ms).toBeGreaterThanOrEqual(70_000)
      expect(attempts[0]?.download_ms).toBe(4_000)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a download that cannot finish', () => {
  it('download_failed after every try, transient, with the billed usage kept', async () => {
    const down = () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ECONNRESET' }) }) }
    const { fetcher } = router([down, down, down, down])
    const { result, attempts } = await run(fetcher)
    expect(result).toMatchObject({ kind: 'failed', transient: true, message: 'ark image download failed (ECONNRESET, 4 tries)', usage: { generated_images: 1 } })
    expect(attempts[0]).toMatchObject({ reason: 'download_failed', billed: true, download_tries: 4 })
  })

  it('stops at once on a bad link (403) and never fetches a host outside Volcano Engine', async () => {
    const { fetcher } = router([() => new Response('denied', { status: 403 })])
    const { result } = await run(fetcher)
    expect(result).toMatchObject({ kind: 'failed', transient: false, message: 'ark image download failed (HTTP 403)' })
    const evil = vi.fn<typeof fetch>(async () => Response.json({ ...answer, data: [{ url: 'https://evil.example.com/a.png' }] }))
    const { result: refused } = await run(evil)
    expect(refused).toMatchObject({ kind: 'failed', message: 'ark image link not on an allowed host' })
    expect(evil).toHaveBeenCalledTimes(1)
  })
})

describe('which failures are worth one more try', () => {
  it.each([
    [() => new Response('{"data":[', { status: 200, headers: { 'content-length': '900' } }), true],
    [() => new Response('<html/>', { status: 200 }), true],
    [() => Response.json({ error: { code: 'InternalServiceError' } }, { status: 500 }), true],
    [() => new Response('bad gateway', { status: 502 }), true],
    [() => Response.json({ error: { code: 'GatewayTimeout' } }, { status: 504 }), true],
    [() => Response.json({ error: { code: 'InvalidParameter' } }, { status: 400 }), false],
    [() => Response.json({ error: { code: 'InputImageSensitiveContentDetected' } }, { status: 400 }), false],
    [() => Response.json({ data: [] }), false],
  ])('case %#', async (response, transient) => {
    const error = await createArkImageProvider({ ...config, fetch: vi.fn<typeof fetch>(async () => response()) }, []).generate(input()).catch((e: unknown) => e)
    expect(error).toMatchObject({ transient })
  })

  it('a connection dropped after sending is transient; one never opened is retried inside the adapter', async () => {
    const reset = vi.fn<typeof fetch>(async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ECONNRESET' }) }) })
    await expect(createArkImageProvider({ ...config, fetch: reset }, []).generate(input())).rejects.toMatchObject({ transient: true })
  })
})

describe('a download that stalls is dropped and resumed (control review)', () => {
  it('resumes with Range after a body that stops sending bytes', async () => {
    const image = Buffer.from(await png(), 'base64')
    const half = Math.floor(image.length / 2)
    // Half the image, then the connection stays open and sends nothing more.
    const stall = () => new Response(new ReadableStream<Uint8Array>({ start(stream) { stream.enqueue(image.subarray(0, half)) } }),
      { headers: { 'content-length': String(image.length) } })
    const rest = () => new Response(image.subarray(half), { status: 206, headers: { 'content-range': `bytes ${half}-${image.length - 1}/${image.length}` } })
    const { fetcher, calls } = router([stall, rest])
    const attempts: ProviderAttempt[] = []
    const result = await createArkImageProvider({ ...config, fetch: fetcher, downloadWaitsMs: [0, 0, 0], downloadIdleMs: 30 }, [])
      .generate(input({ noteAttempt: (attempt) => attempts.push(attempt) }))
    expect(result.contentType).toBe('image/png')
    expect(calls.map((call) => call.range)).toEqual([undefined, `bytes=${half}-`])
    expect(attempts[0]).toMatchObject({ reason: 'ok', download_tries: 2, download_bytes: image.length })
  })

  it('drops a try whose headers never come', async () => {
    const image = Buffer.from(await png(), 'base64')
    const { fetcher, calls } = router([() => new Promise<Response>(() => {}), () => new Response(image)])
    const result = await createArkImageProvider({ ...config, fetch: fetcher, downloadWaitsMs: [0, 0, 0], downloadIdleMs: 30 }, [])
      .generate(input())
    expect(result.contentType).toBe('image/png')
    expect(calls).toHaveLength(2)
  })
})
