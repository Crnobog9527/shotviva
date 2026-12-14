import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

import type { ArkHourlyUsage } from '@/core/volc/ark-usage'

// Compare Ark's billed image count for the production key with recorded images.
// Read-only: it changes no job, charge or refund.
//
// Only the day's total decides (control review of #1108): a job started at 20:59:50 that Ark
// logs at 21:00:20 moves one image between hours, and one near midnight between days, so hours
// are only hints and a small difference is tolerated.

const BEIJING_MS = 8 * 3_600_000
const PAGE = 1_000
// A difference under this many images, or under this share of the day, is not reported.
export const TOLERANCE_IMAGES = 1.5
export const TOLERANCE_SHARE = 0.03
// Ark far below us means the query matched the wrong thing (API key id, model name, billing mode),
// not that Ark billed less: from this many of our images, Ark at under this share of ours.
export const MISMATCH_MIN_IMAGES = 3
export const MISMATCH_SHARE = 0.5

export type ReconcileHour = { hour: number; ark: number; ours: number }
export type ArkReconcileResult = { day: string; ark: number; ours: number; extra: number; hours: ReconcileHour[] }
export type ArkReconcileSummary = ArkReconcileResult | { skipped: string }

// The Beijing calendar day before `now`, as yyyy-MM-dd, with its UTC bounds.
export function previousBeijingDay(now: Date): { day: string; from: string; to: string } {
  const beijingMidnight = Math.floor((now.getTime() + BEIJING_MS) / 86_400_000) * 86_400_000 - BEIJING_MS
  const start = beijingMidnight - 86_400_000
  return {
    day: new Date(start + BEIJING_MS).toISOString().slice(0, 10),
    from: new Date(start).toISOString(),
    to: new Date(beijingMidnight).toISOString(),
  }
}

const beijingHour = (iso: string) => new Date(new Date(iso).getTime() + BEIJING_MS).getUTCHours()

type Row = { created_at: string; provider_usage: { generated_images?: number } | null }

function add(day: ArkHourlyUsage, row: Row) {
  const images = Number(row.provider_usage?.generated_images ?? 0)
  if (!(images > 0)) return
  const hour = beijingHour(row.created_at)
  day.set(hour, (day.get(hour) ?? 0) + images)
}

// Every image a table's rows recorded as made (generated_images, billed failed tries included),
// by the Beijing hour the row started. Paged in a stable order (created_at, id).
async function addTable(db: SupabaseClient, table: 'generation_jobs' | 'admin_test_runs', range: { from: string; to: string }, day: ArkHourlyUsage) {
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.from(table)
      .select('id, created_at, provider_usage')
      .gte('created_at', range.from).lt('created_at', range.to)
      .not('provider_usage->generated_images', 'is', null)
      .order('created_at').order('id').range(offset, offset + PAGE - 1)
    if (error) throw error
    const rows = (data ?? []) as unknown as Row[]
    rows.forEach((row) => add(day, row))
    if (rows.length < PAGE) return
  }
}

// Users' jobs and the admin's template test runs, which run on the production key too.
export async function ourDay(db: SupabaseClient, range: { from: string; to: string }): Promise<ArkHourlyUsage> {
  const day: ArkHourlyUsage = new Map()
  await addTable(db, 'generation_jobs', range, day)
  await addTable(db, 'admin_test_runs', range, day)
  return day
}

const sum = (hours: ArkHourlyUsage) => [...hours.values()].reduce((a, b) => a + b, 0)

// Hours where Ark is still ahead once a shortfall in the hour before or after is netted against
// it (an image counted on each side of an hour boundary), in images.
export function hintHours(ark: ArkHourlyUsage, ours: ArkHourlyUsage): ReconcileHour[] {
  const diff = (hour: number) => (ark.get(hour) ?? 0) - (ours.get(hour) ?? 0)
  return [...new Set([...ark.keys(), ...ours.keys()])].sort((a, b) => a - b)
    .filter((hour) => diff(hour) + Math.min(0, diff(hour - 1)) + Math.min(0, diff(hour + 1)) > 0)
    .map((hour) => ({ hour, ark: ark.get(hour) ?? 0, ours: ours.get(hour) ?? 0 }))
}

export function compareDay(day: string, ark: ArkHourlyUsage, ours: ArkHourlyUsage): { result: ArkReconcileResult; over: boolean; mismatched: boolean } {
  const billed = sum(ark)
  const recorded = sum(ours)
  const extra = billed - recorded
  const over = extra >= TOLERANCE_IMAGES && extra > TOLERANCE_SHARE * recorded
  return {
    result: { day, ark: billed, ours: recorded, extra, hours: over ? hintHours(ark, ours) : [] },
    over,
    // Without this an empty answer (filters matching nothing) would read as "all good" forever.
    mismatched: recorded >= MISMATCH_MIN_IMAGES && billed < MISMATCH_SHARE * recorded,
  }
}

export type ArkReconcileAlertInput = { kind: 'ark_reconcile'; day: string } & (
  | { ark: number; ours: number; extra: number; hours: ReconcileHour[] }
  | { error: string }
  | { mismatch: { ark: number; ours: number } }
)

export type ArkReconcileDeps = {
  db: SupabaseClient
  // null when the credentials or the API key id are not configured: the run is skipped.
  arkUsage: ((day: string) => Promise<ArkHourlyUsage>) | null
  alert: (alert: ArkReconcileAlertInput) => Promise<void>
  now: () => Date
}

const message = (error: unknown) => (error instanceof Error ? error.message.slice(0, 120) : 'unknown')

export async function runArkReconcile(deps: ArkReconcileDeps): Promise<ArkReconcileSummary> {
  if (!deps.arkUsage) return { skipped: 'not_configured' }
  const { day, from, to } = previousBeijingDay(deps.now())
  let ark: ArkHourlyUsage
  let ours: ArkHourlyUsage
  try {
    ark = await deps.arkUsage(day)
    ours = await ourDay(deps.db, { from, to })
  } catch (error) {
    // A broken key, a changed answer or our own read failing must not fail silently (Vercel does
    // not retry a cron): one message a day, with the status or parse message only.
    await deps.alert({ kind: 'ark_reconcile', day, error: message(error) })
    throw error
  }
  const { result, over, mismatched } = compareDay(day, ark, ours)
  if (mismatched) await deps.alert({ kind: 'ark_reconcile', day, mismatch: { ark: result.ark, ours: result.ours } })
  else if (over) await deps.alert({ kind: 'ark_reconcile', ...result })
  return result
}
