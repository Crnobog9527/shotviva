import 'server-only'
import { z } from 'zod'

import { signVolcRequest, type VolcCredentials } from './sign'

// Ark GetInferenceUsage (official doc 82379/2116766): billed usage per hour for one API key.
// Access-key auth only; read-only. Used by the daily reconciliation of what Ark billed against
// what our jobs recorded (seedream recovery E).

const HOST = 'ark.cn-beijing.volcengineapi.com'
const TIMEOUT_MS = 15_000

const answer = z.object({
  Result: z.object({
    Fields: z.array(z.object({ Name: z.string() })),
    Data: z.array(z.array(z.unknown())),
    // The doc lists no paging parameters; DataCount is the row count. A mismatch would mean rows
    // we did not get, which must not read as a smaller day.
    DataCount: z.number().int().nonnegative().optional(),
  }),
})

export type ArkHourlyUsage = Map<number, number>

const HOUR_PATTERNS = [
  /[ T](\d{1,2}):\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/, // 2026-12-09 20:00:00, ISO with offset
  /^\d{8}(\d{2})$/, // 2026120920
  /^(\d{1,2})(?::00(?::00)?)?$/, // 20, "20", 20:00
]

// The Beijing hour of a GetInferenceUsage row ("2026-12-09 20:00:00", "2026120920", "20:00", 20).
// An ISO time with an offset is read in Beijing time. null when it is none of those.
export function hourOf(value: unknown): number | null {
  const text = String(value ?? '').trim()
  if (/[T ].*(?:Z|[+-]\d{2}:?\d{2})$/.test(text)) {
    const time = Date.parse(text)
    return Number.isNaN(time) ? null : new Date(time + 8 * 3_600_000).getUTCHours()
  }
  for (const pattern of HOUR_PATTERNS) {
    const match = pattern.exec(text)
    if (!match) continue
    const hour = Number(match[1])
    return Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : null
  }
  return null
}

// Output tokens by hour. Ark's own numbers include calls that ended in an error (a refusal, a
// 4xx), and ReqCnt counts those as requests; a call with no image has no output tokens, and an
// image's are its width × height / 256, so OutputTokens is what was made. Throws when there are
// rows but none can be read: a changed format must never look like an empty, matching day.
export function hourlyOutputTokens(body: unknown): ArkHourlyUsage {
  const { Result } = answer.parse(body)
  const names = Result.Fields.map((field) => field.Name)
  const hourAt = names.indexOf('Hour')
  const tokensAt = names.indexOf('OutputTokens')
  if (hourAt < 0 || tokensAt < 0) throw new Error('GetInferenceUsage answer without Hour/OutputTokens')
  if (Result.DataCount !== undefined && Result.DataCount !== Result.Data.length) throw new Error('GetInferenceUsage answer is partial (DataCount)')
  const hours: ArkHourlyUsage = new Map()
  for (const row of Result.Data) {
    const hour = hourOf(row[hourAt])
    const tokens = Number(row[tokensAt])
    if (hour === null || !Number.isFinite(tokens)) throw new Error('GetInferenceUsage row not readable (Hour/OutputTokens)')
    hours.set(hour, (hours.get(hour) ?? 0) + tokens)
  }
  return hours
}

// Output tokens Ark billed (BillingStatus normal: pay-as-you-go) for this API key and our models,
// on one Beijing day, by hour.
export async function arkHourlyOutputTokens(
  args: { credentials: VolcCredentials; apikeyId: string; models: string[]; day: string },
  deps: { fetch: typeof fetch; now: () => Date },
): Promise<ArkHourlyUsage> {
  const filters = [
    { Key: 'ApikeyID', Values: [args.apikeyId] },
    { Key: 'BillingStatus', Values: ['normal'] },
    ...(args.models.length ? [{ Key: 'ModelName', Values: args.models }] : []),
  ]
  const body = JSON.stringify({ StartTime: args.day, EndTime: args.day, QueryInterval: 'Hour', Filters: filters })
  const query = { Action: 'GetInferenceUsage', Version: '2024-01-01' }
  const headers = signVolcRequest({
    method: 'POST', host: HOST, path: '/', query, body, region: 'cn-beijing', service: 'ark',
    headers: { 'Content-Type': 'application/json' }, now: deps.now(),
  }, args.credentials)
  const response = await deps.fetch(`https://${HOST}/?${new URLSearchParams(query)}`, {
    method: 'POST', headers, body, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store',
  })
  if (!response.ok) throw new Error(`GetInferenceUsage HTTP ${response.status}`)
  return hourlyOutputTokens(await response.json())
}
