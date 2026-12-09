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
  }),
})

export type ArkHourlyUsage = Map<number, number>

// "2026-12-09 20:00:00", "20" or 20 → 20.
export function hourOf(value: unknown): number | null {
  const text = String(value ?? '')
  const match = /(\d{1,2}):00(?::00)?$/.exec(text) ?? /^(\d{1,2})$/.exec(text)
  const hour = match ? Number(match[1]) : NaN
  return Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : null
}

export function hourlyRequests(body: unknown): ArkHourlyUsage {
  const { Result } = answer.parse(body)
  const names = Result.Fields.map((field) => field.Name)
  const hourAt = names.indexOf('Hour')
  const countAt = names.indexOf('ReqCnt')
  if (hourAt < 0 || countAt < 0) throw new Error('GetInferenceUsage answer without Hour/ReqCnt')
  const hours: ArkHourlyUsage = new Map()
  for (const row of Result.Data) {
    const hour = hourOf(row[hourAt])
    const count = Number(row[countAt])
    if (hour === null || !Number.isFinite(count)) continue
    hours.set(hour, (hours.get(hour) ?? 0) + count)
  }
  return hours
}

// Requests Ark billed (BillingStatus normal) for this API key and model on one Beijing day, by hour.
export async function arkHourlyRequests(
  args: { credentials: VolcCredentials; apikeyId: string; model?: string; day: string },
  deps: { fetch: typeof fetch; now: () => Date },
): Promise<ArkHourlyUsage> {
  const filters = [
    { Key: 'ApikeyID', Values: [args.apikeyId] },
    { Key: 'BillingStatus', Values: ['normal'] },
    ...(args.model ? [{ Key: 'ModelName', Values: [args.model] }] : []),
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
  return hourlyRequests(await response.json())
}
