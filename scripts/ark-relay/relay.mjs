// Ark relay: a pass-through for Volcano Engine Ark (火山方舟, cn-beijing only), deployed in
// Volcano Engine's own network so the cross-border hop from Vercel lands on a gateway instead of
// on Ark directly. Shotviva points the Seedream provider row's base_url at
//   https://<relay host>/<RELAY_SECRET>/api/v3
// and nothing else changes: the caller's own Authorization header (the Ark key) is forwarded,
// the relay keeps no key of its own. Switching the row back to the Ark URL undoes it.
//
// Only two Ark calls pass: POST images/generations and GET models. Everything else is 404, so
// the URL is not an open proxy even to someone who learns it. No dependencies: Node 18+.

import { timingSafeEqual } from 'node:crypto'

export const ARK_ORIGIN = 'https://ark.cn-beijing.volces.com'
const ROUTES = new Map([['POST images/generations', true], ['GET models', true]])
const FORWARD_REQUEST = ['authorization', 'content-type', 'accept']
// Shotviva's own id for the call (sv-<job12>-<n>), forwarded so it reaches Ark's call logs, and
// logged here: the one field that ties this relay's line, Ark's log and the job together.
const CLIENT_ID = /^sv-[0-9a-f]{12}-\d{1,3}$/
// Ark's request id, logged when it looks like one; anything else in a header is never logged.
const SAFE_ID = /^[\w.:-]{1,80}$/
const FORWARD_RESPONSE = ['content-type', 'x-request-id', 'x-client-request-id']
// Connect-phase failures only: the body never reached Ark, so one more try cannot bill twice.
const CONNECT_FAILURES = new Set(['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'])
const MAX_BODY = 16 * 1024 * 1024
// Longer than Shotviva's own provider deadline (240 s), so the caller always aborts first.
export const UPSTREAM_TIMEOUT_MS = 300_000

function sameSecret(given, expected) {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

function errorCode(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return error.name
  return error?.cause?.code ?? (typeof error?.code === 'string' ? error.code : undefined) ?? error?.name ?? 'unknown'
}

function reply(res, status, code) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ error: { code, message: `relay: ${code}` } }))
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw Object.assign(new Error('body too large'), { code: 'RelayBodyTooLarge' })
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

// Returns the Ark path ("images/generations") for an allowed request, else null.
export function routeFor(method, url, secret) {
  const path = new URL(url, 'http://relay').pathname
  const [given, ...rest] = path.slice(1).split('/')
  if (!given || !sameSecret(given, secret)) return null
  const tail = rest.join('/')
  if (!tail.startsWith('api/v3/')) return null
  const arkPath = tail.slice('api/v3/'.length)
  return ROUTES.has(`${method} ${arkPath}`) ? arkPath : null
}

const safe = (value, pattern) => (typeof value === 'string' && pattern.test(value) ? value : undefined)

// One JSON line per call on stdout (veFaaS delivers stdout to TLS once its log switch is on).
// Ids, statuses, sizes and timings only: never the secret, the Ark key, the prompt or an image.
// Written once, when both sides are done: the caller's connection closed and Ark's call settled.
// A caller that gives up first (Shotviva's deadline while Ark is still generating) does not end
// the call: Ark goes on and bills, so the line waits for Ark's status and request id and says
// when the caller left (caller_closed_ms, outcome client_closed).
function callLog(arkPath, req, log) {
  const started = Date.now()
  const at = () => Date.now() - started
  const line = {
    msg: 'ark call', path: arkPath, client_id: safe(req.headers['x-client-request-id'], CLIENT_ID),
    outcome: 'pending', connect_retries: 0,
  }
  const state = { closed: false, settled: false, written: false }
  const write = () => {
    if (state.written) return
    state.written = true
    log(JSON.stringify({ ...line, total_ms: at() }))
  }
  return {
    line,
    at,
    // res 'close': finished says whether the whole answer was sent.
    closed(finished) {
      state.closed = true
      if (!state.settled) line.caller_closed_ms = at()
      else if (!finished && line.outcome === 'ok') line.outcome = 'client_closed'
      if (state.settled) write()
    },
    // The call's outcome is known (Ark answered, failed, or the request was refused).
    settle(outcome) {
      state.settled = true
      line.outcome = state.closed && outcome === 'ok' ? 'client_closed' : outcome
      if (state.closed) write()
    },
  }
}

async function upstreamCall(fetchImpl, url, init, retryDelayMs, call) {
  for (let attempt = 0; ; attempt++) {
    try {
      const upstream = await fetchImpl(url, init)
      call.line.upstream_headers_ms = call.at()
      return upstream
    } catch (error) {
      const code = errorCode(error)
      if (attempt === 0 && CONNECT_FAILURES.has(code)) {
        call.line.connect_retries = 1
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
        continue
      }
      throw error
    }
  }
}

function forwarded(upstream, call) {
  const out = {}
  for (const name of FORWARD_RESPONSE) {
    const value = upstream.headers.get(name)
    if (value) out[name] = value
  }
  call.line.status = upstream.status
  call.line.ark_request_id = safe(upstream.headers.get('x-request-id'), SAFE_ID)
  return out
}

export function createRelay({ secret, origin = ARK_ORIGIN, fetchImpl = fetch, retryDelayMs = 1_000, timeoutMs = UPSTREAM_TIMEOUT_MS, log = console.log }) {
  if (typeof secret !== 'string' || secret.length < 24) throw new Error('RELAY_SECRET must be at least 24 characters')
  return async function handle(req, res) {
    const arkPath = routeFor(req.method ?? '', req.url ?? '/', secret)
    if (!arkPath) return reply(res, 404, 'RelayNotFound')
    const call = callLog(arkPath, req, log)
    res.on('close', () => call.closed(res.writableFinished))
    let body
    try {
      body = req.method === 'POST' ? await readBody(req) : undefined
    } catch (error) {
      call.settle('bad_request')
      return reply(res, error?.code === 'RelayBodyTooLarge' ? 413 : 400, error?.code ?? 'RelayBadRequest')
    }
    call.line.request_bytes = body?.length ?? 0
    const headers = {}
    for (const name of FORWARD_REQUEST) if (req.headers[name]) headers[name] = req.headers[name]
    if (call.line.client_id) headers['x-client-request-id'] = call.line.client_id
    let upstream
    try {
      upstream = await upstreamCall(fetchImpl, `${origin}/api/v3/${arkPath}`, { method: req.method, headers, body, signal: AbortSignal.timeout(timeoutMs) }, retryDelayMs, call)
    } catch (error) {
      const code = safe(errorCode(error), SAFE_ID) ?? 'unknown'
      call.line.code = code
      call.settle(code === 'TimeoutError' ? 'upstream_timeout' : 'upstream_failed')
      return code === 'TimeoutError' ? reply(res, 504, 'RelayTimeout') : reply(res, 502, `RelayUpstream_${code}`)
    }
    const out = forwarded(upstream, call)
    let payload
    try {
      payload = Buffer.from(await upstream.arrayBuffer())
    } catch (error) {
      // Ark answered but its body broke off: the image may exist and be billed. Logged with Ark's
      // request id and the client id so it can be found in Ark's call logs.
      call.line.code = safe(errorCode(error), SAFE_ID) ?? 'unknown'
      call.settle('upstream_body_failed')
      return reply(res, 502, `RelayUpstreamBody_${call.line.code}`)
    }
    call.line.response_bytes = payload.length
    call.line.upstream_body_ms = call.at()
    call.settle('ok')
    out['content-length'] = String(payload.length)
    res.writeHead(upstream.status, out)
    res.end(payload)
  }
}
