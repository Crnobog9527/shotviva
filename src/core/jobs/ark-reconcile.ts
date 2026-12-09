import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

import type { ArkHourlyUsage } from '@/core/volc/ark-usage'

// Seedream recovery E: once a day, the output tokens Ark billed for the production API key
// against the images our own records say were made (users' jobs and admin test runs), in the same
// unit: an image is width × height / 256 tokens. Read-only: it changes no job, charge or refund.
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

// Tokens of one image at a job's tier and ratio, as Ark sizes it.
export type ImageTokens = (resolution: string, aspectRatio: string) => number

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

type Row = { id: string; created_at: string; resolution: string | null; aspect_ratio: string | null; provider_usage: { generated_images?: number } | null }

export type OurDay = { tokens: ArkHourlyUsage; images: number }

function add(day: OurDay, row: Row, imageTokens: ImageTokens) {
  const images = Number(row.provider_usage?.generated_images ?? 0)
  if (!(images > 0)) return
  const hour = beijingHour(row.created_at)
  day.tokens.set(hour, (day.tokens.get(hour) ?? 0) + images * imageTokens(row.resolution ?? '1k', row.aspect_ratio ?? '1:1'))
  day.images += images
}

// Every image a table's rows recorded as made (generated_images, billed failed tries included),
// by the Beijing hour the row started. Paged in a stable order (created_at, id).
async function addTable(db: SupabaseClient, table: 'generation_jobs' | 'admin_test_runs', range: { from: string; to: string }, day: OurDay, imageTokens: ImageTokens) {
  const resolution = table === 'generation_jobs' ? 'resolution:inputs->>resolution' : 'resolution'
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.from(table)
      .select(`id, created_at, ${resolution}, aspect_ratio:inputs->>aspect_ratio, provider_usage`)
      .gte('created_at', range.from).lt('created_at', range.to)
      .not('provider_usage->generated_images', 'is', null)
      .order('created_at').order('id').range(offset, offset + PAGE - 1)
    if (error) throw error
    const rows = (data ?? []) as unknown as Row[]
    rows.forEach((row) => add(day, row, imageTokens))
    if (rows.length < PAGE) return
  }
}

// Users' jobs and the admin's template test runs, which run on the production key too.
export async function ourDay(db: SupabaseClient, range: { from: string; to: string }, imageTokens: ImageTokens): Promise<OurDay> {
  const day: OurDay = { tokens: new Map(), images: 0 }
  await addTable(db, 'generation_jobs', range, day, imageTokens)
  await addTable(db, 'admin_test_runs', range, day, imageTokens)
  return day
}

const sum = (hours: ArkHourlyUsage) => [...hours.values()].reduce((a, b) => a + b, 0)
const round1 = (value: number) => Math.round(value * 10) / 10

// Hours where Ark is still ahead once a shortfall in the hour before or after is netted against
// it (an image counted on each side of an hour boundary), in images.
export function hintHours(ark: ArkHourlyUsage, ours: ArkHourlyUsage, perImage: number): ReconcileHour[] {
  const diff = (hour: number) => (ark.get(hour) ?? 0) - (ours.get(hour) ?? 0)
  return [...new Set([...ark.keys(), ...ours.keys()])].sort((a, b) => a - b)
    .filter((hour) => diff(hour) + Math.min(0, diff(hour - 1)) + Math.min(0, diff(hour + 1)) >= perImage / 2)
    .map((hour) => ({ hour, ark: round1((ark.get(hour) ?? 0) / perImage), ours: round1((ours.get(hour) ?? 0) / perImage) }))
}

// The day in images (tokens over one image's tokens), and whether Ark is ahead by more than the
// tolerance.
export function compareDay(day: string, ark: ArkHourlyUsage, ours: OurDay, fallbackImageTokens: number): { result: ArkReconcileResult; over: boolean; mismatched: boolean } {
  const ourTokens = sum(ours.tokens)
  const perImage = ours.images > 0 ? ourTokens / ours.images : fallbackImageTokens
  const gap = sum(ark) - ourTokens
  const extra = round1(gap / perImage)
  const over = extra >= TOLERANCE_IMAGES && gap > TOLERANCE_SHARE * ourTokens
  return {
    result: { day, ark: round1(sum(ark) / perImage), ours: ours.images, extra, hours: over ? hintHours(ark, ours.tokens, perImage) : [] },
    over,
    // Without this an empty answer (filters matching nothing) would read as "all good" forever.
    mismatched: ours.images >= MISMATCH_MIN_IMAGES && sum(ark) < MISMATCH_SHARE * ourTokens,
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
  imageTokens: ImageTokens
  alert: (alert: ArkReconcileAlertInput) => Promise<void>
  now: () => Date
}

const message = (error: unknown) => (error instanceof Error ? error.message.slice(0, 120) : 'unknown')

export async function runArkReconcile(deps: ArkReconcileDeps): Promise<ArkReconcileSummary> {
  if (!deps.arkUsage) return { skipped: 'not_configured' }
  const { day, from, to } = previousBeijingDay(deps.now())
  let ark: ArkHourlyUsage
  let ours: OurDay
  try {
    ark = await deps.arkUsage(day)
    ours = await ourDay(deps.db, { from, to }, deps.imageTokens)
  } catch (error) {
    // A broken key, a changed answer or our own read failing must not fail silently (Vercel does
    // not retry a cron): one message a day, with the status or parse message only.
    await deps.alert({ kind: 'ark_reconcile', day, error: message(error) })
    throw error
  }
  const { result, over, mismatched } = compareDay(day, ark, ours, deps.imageTokens('2k', '1:1'))
  if (mismatched) await deps.alert({ kind: 'ark_reconcile', day, mismatch: { ark: result.ark, ours: result.ours } })
  else if (over) await deps.alert({ kind: 'ark_reconcile', ...result })
  return result
}
