import { z } from 'zod'

// One try at a provider call, as the adapter saw it (seedream-failures 2026-12-09). On that night
// 15 of 24 Seedream jobs failed as either `provider exceeded 240000ms` or `ark returned no image`,
// and nothing logged said whether the image was cut off on the way back, never started, or refused.
// Each adapter fills this record while it works, so a deadline that wins mid-call still knows how
// far it got. Never holds the prompt, image bytes, keys, the provider's free-text message or
// anything about the user: counts, codes, header values and timings only.

// Why an attempt did not yield an image (or 'ok'). Stable strings: logs, alerts and the admin read
// them, and generation_jobs.provider_attempts keeps them.
export const ATTEMPT_REASONS = [
  'ok',
  // Body shorter than its Content-Length, or the connection broke while reading it.
  'truncated_body',
  // 2xx with no bytes at all.
  'empty_body',
  // 2xx whose body is not JSON (an HTML gateway page, a cut that happened to land on a boundary).
  'non_json',
  // 2xx JSON without an image and without an error code.
  'empty_data',
  // 408 / 504 from the provider or a gateway in front of it.
  'gateway_timeout',
  // 429 that clears by waiting (not a quota or billing 429).
  'rate_limited',
  // The provider's moderation declined the input or the output.
  'content_rejected',
  // Any other 4xx: our request, the key or the account (quota, billing).
  'http_4xx',
  // Any other 5xx: the provider, or a relay in front of it (502 RelayUpstream_*).
  'http_5xx',
  // A 2xx with an error code the provider did not explain further.
  'provider_error',
  // The image arrived but would not decode.
  'unusable_image',
  // The vendor made the image and returned its link, but every download of it failed.
  'download_failed',
  // The job's deadline stopped the attempt before any response header arrived.
  'deadline_no_headers',
  // The deadline stopped it while the body was still arriving.
  'deadline_in_body',
  // The deadline stopped an adapter that does not report its phases.
  'deadline',
  // The connection failed before a response: network_<code> (network_UND_ERR_CONNECT_TIMEOUT…).
  'network',
] as const
export type AttemptReason = (typeof ATTEMPT_REASONS)[number]

// What an attempt reports. Field names are snake_case because they are stored as they are.
// sv-<12 hex of the job id>-<attempt n>: a job and its tries, nothing else.
export const CLIENT_REQUEST_ID = /^sv-[0-9a-f]{12}-\d{1,3}$/

export function clientRequestPrefix(jobId: string): string | undefined {
  const hex = jobId.replace(/-/g, '').toLowerCase().slice(0, 12)
  return /^[0-9a-f]{12}$/.test(hex) ? `sv-${hex}` : undefined
}

export function clientRequestId(prefix: string | undefined, n: number): string | undefined {
  const id = prefix ? `${prefix}-${n}` : undefined
  return id && CLIENT_REQUEST_ID.test(id) ? id : undefined
}

export type ProviderAttempt = {
  // 1 for the first try.
  n: number
  // Unset while the attempt is still running.
  reason?: AttemptReason
  // The undici / errno code for 'network' and 'truncated_body' (ECONNRESET, UND_ERR_SOCKET…).
  network?: string
  started_at: number
  // From the start of this attempt to the response headers, and to the end of the body.
  headers_ms?: number
  body_ms?: number
  status?: number
  content_type?: string
  content_length?: number
  // Body bytes actually read (also while still reading, for a deadline mid-body).
  bytes?: number
  json?: boolean
  parse_error?: string
  // Top-level keys of the parsed body, e.g. ["created","data","model","usage"].
  keys?: string[]
  error_code?: string
  // Length of data[] in the parsed body.
  data?: number
  // The provider's and any relay's request ids, for their console's call records.
  request_id?: string
  // What we sent as X-Client-Request-Id (sv-<job12>-<n>), the key into the vendor's call logs.
  client_request_id?: string
  // The vendor reported a generated image for this attempt (Ark bills those).
  billed?: boolean
  // Ark's response_format url: the image fetched from its storage after the answer. Tries
  // (Range-resumed), bytes received, and time from the start of the download (after Ark answered)
  // to its end: the download alone, not the generation (body_ms is when Ark's answer ended).
  download_tries?: number
  download_bytes?: number
  download_ms?: number
  // Not reported as billed, but the request reached the vendor and the answer never fully came
  // back (gateway timeout, cut-off body, deadline, a connection dropped after sending): the
  // vendor may have made and billed the image. Set when stored; check the vendor's call records.
  maybe_billed?: boolean
}

// The deadline stopped an attempt that had no reason yet: which phase it was in.
export function closeAtDeadline(attempt: ProviderAttempt, now = Date.now()): ProviderAttempt {
  if (attempt.reason) return attempt
  const reason: AttemptReason = attempt.headers_ms === undefined ? 'deadline_no_headers' : 'deadline_in_body'
  return { ...attempt, reason, body_ms: attempt.headers_ms === undefined ? undefined : now - attempt.started_at }
}

// One record for an adapter that reported none, from the error it threw.
export function attemptFromError(kind: string | null, timedOut: boolean, startedAt: number, now = Date.now()): ProviderAttempt {
  const reason: AttemptReason = timedOut ? 'deadline'
    : kind === 'content_rejected' ? 'content_rejected'
      : kind === 'rate_limited' ? 'rate_limited'
        : kind === 'timeout' ? 'gateway_timeout' : 'provider_error'
  return { n: 1, reason, started_at: startedAt, body_ms: now - startedAt }
}

// The attempt's reason as one code for logs and alerts: network_<code> for network failures.
export function reasonCode(attempt: Pick<ProviderAttempt, 'reason' | 'network'>): string {
  if (!attempt.reason) return 'unknown'
  return attempt.reason === 'network' ? `network_${attempt.network ?? 'unknown'}` : attempt.reason
}

// Stored form (generation_jobs.provider_attempts): the absolute start time dropped, bounded so a
// misbehaving adapter cannot write an unbounded row.
const stored = z.object({
  n: z.number().int().positive(),
  reason: z.enum(ATTEMPT_REASONS),
  network: z.string().max(60).optional(),
  headers_ms: z.number().int().nonnegative().optional(),
  body_ms: z.number().int().nonnegative().optional(),
  status: z.number().int().optional(),
  content_type: z.string().max(100).optional(),
  content_length: z.number().int().nonnegative().optional(),
  bytes: z.number().int().nonnegative().optional(),
  json: z.boolean().optional(),
  parse_error: z.string().max(60).optional(),
  keys: z.array(z.string().max(40)).max(20).optional(),
  error_code: z.string().max(120).optional(),
  data: z.number().int().nonnegative().optional(),
  request_id: z.string().max(200).optional(),
  client_request_id: z.string().regex(CLIENT_REQUEST_ID).optional(),
  billed: z.boolean().optional(),
  download_tries: z.number().int().nonnegative().optional(),
  download_bytes: z.number().int().nonnegative().optional(),
  download_ms: z.number().int().nonnegative().optional(),
  maybe_billed: z.boolean().optional(),
})
export type StoredAttempt = z.infer<typeof stored>
export const storedAttempts = z.array(stored).max(10)

// Codes of a connection that never opened: the request cannot have reached the vendor.
const NEVER_SENT = new Set(['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'])
const UNCERTAIN = new Set<AttemptReason>(['gateway_timeout', 'http_5xx', 'truncated_body', 'empty_body', 'non_json', 'deadline_no_headers', 'deadline_in_body', 'deadline'])

function maybeBilled(attempt: ProviderAttempt): boolean {
  if (attempt.billed || !attempt.reason) return false
  if (attempt.reason === 'network') return !NEVER_SENT.has(attempt.network ?? '')
  return UNCERTAIN.has(attempt.reason)
}

// An attempt still open is closed as stopped by the deadline (the only way one stays open). The
// last ten are kept: the end of a long run says how the job ended.
export function toStored(attempts: readonly ProviderAttempt[], now = Date.now()): StoredAttempt[] {
  return attempts.slice(-10).map((attempt) => {
    const closed = closeAtDeadline(attempt, now)
    const rest: Omit<ProviderAttempt, 'started_at'> & { started_at?: number } = { ...closed, ...(maybeBilled(closed) ? { maybe_billed: true } : {}) }
    delete rest.started_at
    const clean = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))
    for (const key of ['headers_ms', 'body_ms', 'download_ms'] as const) if (typeof clean[key] === 'number') clean[key] = Math.round(clean[key] as number)
    const parsed = stored.safeParse(clean)
    return parsed.success ? parsed.data : { n: rest.n, reason: rest.reason ?? 'deadline_no_headers' }
  })
}
