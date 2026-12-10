import 'server-only'
import { z } from 'zod'

import { CLIENT_REQUEST_ID } from '../jobs/provider-attempt'
import { signVolcRequest, type VolcCredentials } from './sign'

// TLS SearchLogs (official doc 6470/112195) over Ark's call log topic `ark-inference-log` (doc
// 82379/2842548): the one record of a call whose answer never reached us, found by the client
// request id we sent with it (sv-<job12>-<n>). Read-only. The query carries that id and nothing
// else; the answer is parsed here and only what recovery needs leaves this file (never the
// request's input, which holds the prompt and the customer's photo).

const HOST = 'tls-cn-beijing.volces.com'
const TIMEOUT_MS = 15_000

export type ArkLogRecord = {
  clientId: string
  endpointId: string | null
  modelName: string | null
  statusCode: number | null
  errorCode: string | null
  // The Image Generation API's response body (data[].url, data[].size, usage), as Ark logged it.
  output: unknown
}

const answer = z.object({ Logs: z.array(z.record(z.string(), z.unknown())).default([]) })

const text = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : null)

function json(value: unknown): unknown {
  if (typeof value !== 'string') return value ?? null
  try { return JSON.parse(value) } catch { return null }
}

function object(value: unknown): Record<string, unknown> {
  const parsed = json(value)
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
}

// The id we sent with the call. Ark logs it in `extra.headers`, `extra` being a JSON string (real
// record read 2026-12-10); the documented top-level field is taken when that header is absent.
function clientIdOf(log: Record<string, unknown>): unknown {
  const headers = Object.entries(object(object(log.extra).headers))
  const header = headers.find(([name]) => name.toLowerCase() === 'x-client-request-id')
  return header ? header[1] : log['X-Client-Request-Id']
}

// `extra.status.status_code` may arrive flat (a dotted key) or as nested JSON.
function statusOf(log: Record<string, unknown>) {
  const extra = json(log.extra) as { status?: { status_code?: unknown; code?: unknown } } | null
  const code = log['extra.status.status_code'] ?? extra?.status?.status_code
  const number = Number(code)
  return {
    statusCode: Number.isInteger(number) && number > 0 ? number : null,
    errorCode: text(log['extra.status.code'] ?? extra?.status?.code),
  }
}

// Only records whose own client request id is exactly the id asked for: the full-text query
// may also match other text.
export function arkLogRecords(body: unknown, clientId: string): ArkLogRecord[] {
  return answer.parse(body).Logs
    .filter((log) => clientIdOf(log) === clientId)
    .map((log) => ({
      clientId,
      endpointId: text(log.endpoint_id),
      modelName: text(log.model_name),
      ...statusOf(log),
      output: json(log.output),
    }))
}

export type TlsSearch = { credentials: VolcCredentials; topicId: string }

// Every logged call with this client request id between from and to (ms).
export async function searchArkLog(
  search: TlsSearch, clientId: string, window: { from: number; to: number },
  deps: { fetch: typeof fetch; now: () => Date; signal?: AbortSignal },
): Promise<ArkLogRecord[]> {
  if (!CLIENT_REQUEST_ID.test(clientId)) throw new Error('not a client request id')
  const body = JSON.stringify({
    TopicId: search.topicId, Query: `"${clientId}"`, StartTime: window.from, EndTime: window.to, Limit: 20, Sort: 'desc',
  })
  const headers = signVolcRequest({
    method: 'POST', host: HOST, path: '/SearchLogs', body, region: 'cn-beijing', service: 'TLS',
    headers: { 'Content-Type': 'application/json', 'X-Tls-Apiversion': '0.3.0' }, now: deps.now(),
  }, search.credentials)
  const response = await deps.fetch(`https://${HOST}/SearchLogs`, {
    method: 'POST', headers, body, cache: 'no-store',
    // Its own limit, and the caller's deadline for the whole look-up when given.
    signal: deps.signal ? AbortSignal.any([deps.signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
  })
  // Status only: an error body could echo the query, which is fine, but nothing else is needed.
  if (!response.ok) throw new Error(`TLS SearchLogs HTTP ${response.status}`)
  return arkLogRecords(await response.json(), clientId)
}
