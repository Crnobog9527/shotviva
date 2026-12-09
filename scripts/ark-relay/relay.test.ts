import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { createRelay, routeFor } from './relay.mjs'

const SECRET = 'a'.repeat(32)
let server: Server | undefined

afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())))

async function start(fetchImpl: typeof fetch): Promise<string> {
  const handle = createRelay({ secret: SECRET, fetchImpl, retryDelayMs: 1 })
  server = createServer((req, res) => void handle(req, res))
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`
}

function connectError(code: string): Error {
  return Object.assign(new TypeError('fetch failed'), { cause: { code } })
}

describe('routeFor', () => {
  it('allows only the two Ark calls behind the secret', () => {
    expect(routeFor('POST', `/${SECRET}/api/v3/images/generations`, SECRET)).toBe('images/generations')
    expect(routeFor('GET', `/${SECRET}/api/v3/models`, SECRET)).toBe('models')
    expect(routeFor('GET', `/${SECRET}/api/v3/images/generations`, SECRET)).toBeNull()
    expect(routeFor('POST', `/${SECRET}/api/v3/chat/completions`, SECRET)).toBeNull()
    expect(routeFor('POST', `/${'b'.repeat(32)}/api/v3/images/generations`, SECRET)).toBeNull()
    expect(routeFor('POST', '/api/v3/images/generations', SECRET)).toBeNull()
    expect(routeFor('POST', `/${SECRET}/api/v3/../v3/images/generations`, SECRET)).toBe('images/generations')
  })

  it('refuses a short secret', () => {
    expect(() => createRelay({ secret: 'short' })).toThrow()
  })
})

describe('relay', () => {
  it('forwards the body and the caller key, and returns Ark status and body', async () => {
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) =>
      new Response(JSON.stringify({ seen: (init.body as Buffer).toString() }), {
        status: 200, headers: { 'content-type': 'application/json', 'x-request-id': 'r1', 'set-cookie': 'x=1' },
      }))
    const base = await start(fetchImpl as unknown as typeof fetch)
    const res = await fetch(`${base}/${SECRET}/api/v3/images/generations`, {
      method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json', cookie: 'c=1' }, body: '{"p":1}',
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ seen: '{"p":1}' })
    expect(res.headers.get('x-request-id')).toBe('r1')
    expect(res.headers.get('set-cookie')).toBeNull()
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://ark.cn-beijing.volces.com/api/v3/images/generations')
    expect(init.headers).toEqual({ authorization: 'Bearer k', 'content-type': 'application/json', accept: '*/*' })
  })

  it('passes Ark errors through unchanged', async () => {
    const base = await start((async () => new Response('{"error":{"code":"InvalidParameter"}}', { status: 400 })) as unknown as typeof fetch)
    const res = await fetch(`${base}/${SECRET}/api/v3/images/generations`, { method: 'POST', body: '{}' })
    expect(res.status).toBe(400)
    expect(await res.text()).toContain('InvalidParameter')
  })

  it('retries one connect failure, then succeeds', async () => {
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(connectError('UND_ERR_CONNECT_TIMEOUT'))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
    const base = await start(fetchImpl as unknown as typeof fetch)
    const res = await fetch(`${base}/${SECRET}/api/v3/models`)
    expect(res.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('does not retry a failure after the connection was made', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(connectError('ECONNRESET'))
    const base = await start(fetchImpl as unknown as typeof fetch)
    const res = await fetch(`${base}/${SECRET}/api/v3/images/generations`, { method: 'POST', body: '{}' })
    expect(res.status).toBe(502)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('404s anything outside the allow-list without calling Ark', async () => {
    const fetchImpl = vi.fn()
    const base = await start(fetchImpl as unknown as typeof fetch)
    expect((await fetch(`${base}/`)).status).toBe(404)
    expect((await fetch(`${base}/${SECRET}/api/v3/chat/completions`, { method: 'POST', body: '{}' })).status).toBe(404)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('relay timeout', () => {
  it('answers 504 RelayTimeout when Ark does not answer in time', async () => {
    const fetchImpl = vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(init.signal!.reason))
    }))
    const handle = createRelay({ secret: SECRET, fetchImpl: fetchImpl as unknown as typeof fetch, timeoutMs: 20 })
    server = createServer((req, res) => void handle(req, res))
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
    const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`
    const res = await fetch(`${base}/${SECRET}/api/v3/images/generations`, { method: 'POST', body: '{}' })
    expect(res.status).toBe(504)
    expect(await res.text()).toContain('RelayTimeout')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})

// One JSON line per call (seedream recovery B): ids, statuses, sizes, timings; never the secret,
// the key, the prompt or image data.
async function startLogged(fetchImpl: typeof fetch) {
  const lines: Array<Record<string, unknown>> = []
  const raw: string[] = []
  const handle = createRelay({ secret: SECRET, fetchImpl, retryDelayMs: 1, log: (text: string) => { raw.push(text); lines.push(JSON.parse(text)) } })
  server = createServer((req, res) => void handle(req, res))
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`
  const settled = () => vi.waitFor(() => expect(lines.length).toBeGreaterThan(0))
  return { base, lines, raw, settled }
}

const PRIVATE = '{"prompt":"private fixture prompt","image":"data:image/png;base64,AAAA"}'

describe('relay call log', () => {
  it('forwards the client id to Ark and logs one line with ids, status, sizes and timings', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"data":[{"url":"https://x.volces.com/a.png?sig=secret"}]}', {
      status: 200, headers: { 'content-type': 'application/json', 'x-request-id': 'ark-req-1' },
    }))
    const { base, lines, raw, settled } = await startLogged(fetchImpl as unknown as typeof fetch)
    const res = await fetch(`${base}/${SECRET}/api/v3/images/generations`, {
      method: 'POST', headers: { authorization: 'Bearer ark-key-secret', 'x-client-request-id': 'sv-3f2504e04f89-2' }, body: PRIVATE,
    })
    expect(res.status).toBe(200)
    await res.text()
    await settled()
    expect((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toMatchObject({ 'x-client-request-id': 'sv-3f2504e04f89-2' })
    expect(lines).toEqual([expect.objectContaining({
      msg: 'ark call', path: 'images/generations', client_id: 'sv-3f2504e04f89-2', ark_request_id: 'ark-req-1', status: 200,
      outcome: 'ok', connect_retries: 0, request_bytes: PRIVATE.length, response_bytes: expect.any(Number),
      upstream_headers_ms: expect.any(Number), upstream_body_ms: expect.any(Number), total_ms: expect.any(Number),
    })])
    for (const secret of [SECRET, 'ark-key-secret', 'private fixture prompt', 'base64', 'sig=secret']) expect(raw.join('')).not.toContain(secret)
  })

  it('drops a client id that is not ours, from the forward and the log', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }))
    const { base, lines, settled } = await startLogged(fetchImpl as unknown as typeof fetch)
    await (await fetch(`${base}/${SECRET}/api/v3/models`, { headers: { 'x-client-request-id': 'user@example.com' } })).text()
    await settled()
    expect((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers).not.toHaveProperty('x-client-request-id')
    expect(lines[0]).not.toHaveProperty('client_id')
  })

  it('logs an upstream failure and a body that broke off after Ark answered', async () => {
    const failing = await startLogged(vi.fn().mockRejectedValue(connectError('ECONNRESET')) as unknown as typeof fetch)
    await (await fetch(`${failing.base}/${SECRET}/api/v3/images/generations`, { method: 'POST', body: '{}', headers: { 'x-client-request-id': 'sv-3f2504e04f89-1' } })).text()
    await failing.settled()
    expect(failing.lines[0]).toMatchObject({ outcome: 'upstream_failed', code: 'ECONNRESET', client_id: 'sv-3f2504e04f89-1' })
    await new Promise<void>((resolve) => server!.close(() => resolve()))

    const cut = new ReadableStream<Uint8Array>({ pull(stream) { stream.error(Object.assign(new TypeError('terminated'), { cause: { code: 'UND_ERR_SOCKET' } })) } })
    const broken = await startLogged((async () => new Response(cut, { status: 200, headers: { 'x-request-id': 'ark-req-2' } })) as unknown as typeof fetch)
    const res = await fetch(`${broken.base}/${SECRET}/api/v3/images/generations`, { method: 'POST', body: '{}' })
    expect(res.status).toBe(502)
    await res.text()
    await broken.settled()
    expect(broken.lines[0]).toMatchObject({ outcome: 'upstream_body_failed', code: 'UND_ERR_SOCKET', ark_request_id: 'ark-req-2', status: 200 })
  })

  it('waits for Ark when the caller gives up first: one line with Ark’s status and request id', async () => {
    let answer: (response: Response) => void = () => {}
    let upstreamSignal: AbortSignal | undefined
    const fetchImpl = vi.fn((_url: string, init: RequestInit) => {
      upstreamSignal = init.signal ?? undefined
      return new Promise<Response>((resolve) => { answer = resolve })
    })
    const { base, lines } = await startLogged(fetchImpl as unknown as typeof fetch)
    const caller = new AbortController()
    const sent = fetch(`${base}/${SECRET}/api/v3/images/generations`, {
      method: 'POST', body: '{}', headers: { 'x-client-request-id': 'sv-3f2504e04f89-1' }, signal: caller.signal,
    }).catch(() => null)
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalled())
    caller.abort()
    await sent
    await new Promise((resolve) => setTimeout(resolve, 50))
    // Nothing yet: Ark is still generating, and its call is left running (it bills either way).
    expect(lines).toEqual([])
    expect(upstreamSignal?.aborted).toBe(false)
    answer(new Response('{"data":[]}', { status: 200, headers: { 'x-request-id': 'ark-req-9' } }))
    await vi.waitFor(() => expect(lines).toHaveLength(1))
    expect(lines[0]).toMatchObject({
      outcome: 'client_closed', status: 200, ark_request_id: 'ark-req-9', client_id: 'sv-3f2504e04f89-1',
      caller_closed_ms: expect.any(Number), upstream_headers_ms: expect.any(Number),
    })
  })

  it('logs the connect retry', async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(connectError('UND_ERR_CONNECT_TIMEOUT')).mockResolvedValueOnce(new Response('{}', { status: 200 }))
    const { base, lines, settled } = await startLogged(fetchImpl as unknown as typeof fetch)
    await (await fetch(`${base}/${SECRET}/api/v3/models`)).text()
    await settled()
    expect(lines[0]).toMatchObject({ outcome: 'ok', connect_retries: 1 })
  })
})
