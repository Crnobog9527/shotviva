import 'server-only'

import { ProviderError } from '@/core/jobs'
import type { ProviderAttempt } from '@/core/jobs/provider-attempt'

// Ark's response_format url (seedream-failures 2026-12-09): the image stays on Ark's object storage
// and the JSON answer is a few hundred bytes, so the answer that proves the image was made (and
// billed) no longer rides on a multi-MB body across the border. The image is then fetched here,
// resuming with Range after a cut, as often as the job's deadline allows: a broken download costs
// a retry of the download, never a second generation. The link is signed: it is never logged.

// Ark serves generated images from its TOS buckets under volces.com (and its CDN volccdn.com).
const ALLOWED_HOST = /(^|\.)(volces|volccdn)\.com$/
// Far above a 4K PNG (~25 MB); a body larger than this is not an image we asked for.
const MAX_BYTES = 64 * 1024 * 1024
export const DOWNLOAD_TRIES = 4
export const DOWNLOAD_RETRY_WAITS_MS = [500, 1_500, 3_000] as const

export function allowedImageUrl(raw: string): URL | null {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && ALLOWED_HOST.test(url.hostname) ? url : null
  } catch {
    return null
  }
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve() }, ms)
    function stop() { clearTimeout(timer); reject(signal.reason) }
    signal.addEventListener('abort', stop, { once: true })
  })
}

type Progress = { chunks: Uint8Array[]; have: number; total: number | null }

// The size of the whole object from Content-Range ("bytes 100-999/1000") or Content-Length.
function totalOf(response: Response, have: number): number | null {
  const range = /\/(\d+)$/.exec(response.headers.get('content-range') ?? '')
  if (range) return Number(range[1])
  const length = Number(response.headers.get('content-length') ?? NaN)
  return Number.isSafeInteger(length) ? length + (response.status === 206 ? have : 0) : null
}

function restart(progress: Progress) {
  progress.chunks = []
  progress.have = 0
}

function refuse(response: Response, error: Error): never {
  response.body?.cancel().catch(() => undefined)
  throw error
}

// 200 (from the start, also when a Range was ignored) or 206 (the rest, starting where we are);
// anything else throws, its body cancelled. A 206 that starts elsewhere is dropped and the next
// try starts over: appending it would corrupt the image.
function accept(response: Response, progress: Progress) {
  if (response.status !== 200 && response.status !== 206) {
    refuse(response, Object.assign(new Error(`HTTP ${response.status}`), { status: response.status }))
  }
  if (response.status === 200) restart(progress)
  else if (rangeStart(response) !== progress.have) {
    restart(progress)
    refuse(response, Object.assign(new Error('range does not start where the image stopped'), { name: 'RangeMismatch' }))
  }
  progress.total = totalOf(response, progress.have) ?? progress.total
}

function rangeStart(response: Response): number | null {
  const start = /^bytes (\d+)-/.exec(response.headers.get('content-range') ?? '')
  return start ? Number(start[1]) : null
}

// A part that delivers no byte for this long is dropped and resumed with Range (control review of
// #1105): on 2026-12-09 the 240 s timeouts looked like a cross-border connection that stays open
// but stops delivering bytes.
export const DOWNLOAD_IDLE_MS = 20_000

const stalled = () => Object.assign(new Error('no bytes within the idle limit'), { name: 'Stalled' })

// Rejects with the signal's reason once it aborts; never resolves otherwise.
function onAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) return reject(signal.reason)
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
}

// One GET, appended to what earlier tries received. Returns when the body ended; throws when it
// broke, or stalled for idleMs (headers or body), or the job's deadline came.
async function fetchPart(url: URL, progress: Progress, fetcher: typeof fetch, signal: AbortSignal, attempt: ProviderAttempt, idleMs: number) {
  const idle = new AbortController()
  let timer = setTimeout(() => idle.abort(stalled()), idleMs)
  const poke = () => {
    clearTimeout(timer)
    timer = setTimeout(() => idle.abort(stalled()), idleMs)
  }
  const either = AbortSignal.any([signal, idle.signal])
  const aborted = onAbort(either)
  aborted.catch(() => undefined)
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let ended = false
  try {
    const headers: Record<string, string> = progress.have > 0 ? { Range: `bytes=${progress.have}-` } : {}
    const response = await Promise.race([fetcher(url, { headers, signal: either, redirect: 'error', cache: 'no-store' }), aborted])
    accept(response, progress)
    if (!response.body) return
    reader = response.body.getReader()
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), aborted])
      if (done) {
        ended = true
        return
      }
      poke()
      progress.chunks.push(value)
      progress.have += value.byteLength
      attempt.download_bytes = progress.have
      if (progress.have > MAX_BYTES) throw Object.assign(new Error('image too large'), { status: 413 })
    }
  } finally {
    clearTimeout(timer)
    if (!ended) reader?.cancel().catch(() => undefined)
  }
}

// One try; true when the whole image is in.
async function fetchedWhole(url: URL, progress: Progress, fetcher: typeof fetch, signal: AbortSignal, attempt: ProviderAttempt, idleMs: number) {
  await fetchPart(url, progress, fetcher, signal, attempt, idleMs)
  return progress.total === null || progress.have === progress.total
}

const stopped = () => new ProviderError('timeout', 'ark image download stopped at deadline')

// What a failed try was, or a ProviderError when it ends the download: the deadline, or a 4xx
// other than 408/429 (the link is bad; trying again will not help).
function triedAndFailed(error: unknown, signal: AbortSignal): string {
  if (signal.aborted) throw stopped()
  const status = (error as { status?: number }).status
  if (status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429) {
    throw new ProviderError('failed', `ark image download failed (HTTP ${status})`)
  }
  return status ? `HTTP ${status}` : errorCode(error)
}

// The image bytes, or a ProviderError: 'timeout' when the deadline stopped it, else a transient
// 'failed' once every try is spent.
export async function downloadImage(
  raw: string, fetcher: typeof fetch, signal: AbortSignal, attempt: ProviderAttempt,
  { waits = DOWNLOAD_RETRY_WAITS_MS, idleMs = DOWNLOAD_IDLE_MS }: { waits?: readonly number[]; idleMs?: number } = {},
): Promise<Uint8Array> {
  const url = allowedImageUrl(raw)
  if (!url) throw new ProviderError('failed', 'ark image link not on an allowed host')
  const progress: Progress = { chunks: [], have: 0, total: null }
  const began = Date.now()
  let last = 'unknown'
  for (let tries = 1; tries <= DOWNLOAD_TRIES; tries++) {
    attempt.download_tries = tries
    try {
      if (await fetchedWhole(url, progress, fetcher, signal, attempt, idleMs)) return Buffer.concat(progress.chunks)
      last = 'short'
    } catch (error) {
      last = triedAndFailed(error, signal)
    } finally {
      attempt.download_ms = Date.now() - began
    }
    if (tries < DOWNLOAD_TRIES) await pause(waits[tries - 1] ?? 3_000, signal).catch(() => { throw stopped() })
  }
  throw new ProviderError('failed', `ark image download failed (${last}, ${DOWNLOAD_TRIES} tries)`, { transient: true })
}

function errorCode(error: unknown): string {
  const cause = error instanceof Error ? error.cause : undefined
  const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined
  return typeof code === 'string' && /^[A-Z0-9_]{2,40}$/.test(code) ? code : error instanceof Error ? error.name : 'unknown'
}
