import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

import type { ArkHourlyUsage } from '@/core/volc/ark-usage'

// Seedream recovery E: once a day, what Ark billed for the production API key, hour by hour,
// against the images our jobs recorded as generated. An hour where Ark billed more is an image we
// paid for and may never have received; the Owner gets one Feishu message per day listing them.
// Read-only: it changes no job, charge or refund.

const BEIJING_MS = 8 * 3_600_000
const PAGE = 1_000

export type ReconcileGap = { hour: number; ark: number; ours: number }
export type ArkReconcileSummary = { day: string; ark: number; ours: number; gaps: ReconcileGap[] } | { skipped: string }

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

function add(hours: ArkHourlyUsage, row: Row) {
  const images = Number(row.provider_usage?.generated_images ?? 0)
  const hour = beijingHour(row.created_at)
  if (images > 0) hours.set(hour, (hours.get(hour) ?? 0) + images)
}

// Images our jobs recorded as generated (provider_usage.generated_images, failed billed tries
// included), by the Beijing hour the job started.
export async function ourHourlyImages(db: SupabaseClient, from: string, to: string): Promise<ArkHourlyUsage> {
  const hours: ArkHourlyUsage = new Map()
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.from('generation_jobs')
      .select('created_at, provider_usage')
      .gte('created_at', from).lt('created_at', to)
      .not('provider_usage->generated_images', 'is', null)
      .order('created_at').range(offset, offset + PAGE - 1)
    if (error) throw error
    const rows = (data ?? []) as Row[]
    rows.forEach((row) => add(hours, row))
    if (rows.length < PAGE) return hours
  }
}

export function gapsOf(ark: ArkHourlyUsage, ours: ArkHourlyUsage): ReconcileGap[] {
  return [...ark.entries()]
    .map(([hour, count]) => ({ hour, ark: count, ours: ours.get(hour) ?? 0 }))
    .filter((gap) => gap.ark > gap.ours)
    .sort((a, b) => a.hour - b.hour)
}

const sum = (hours: ArkHourlyUsage) => [...hours.values()].reduce((a, b) => a + b, 0)

export type ArkReconcileDeps = {
  db: SupabaseClient
  // null when the credentials or the API key id are not configured: the run is skipped.
  arkUsage: ((day: string) => Promise<ArkHourlyUsage>) | null
  alert: (alert: { kind: 'ark_reconcile'; day: string; ark: number; ours: number; gaps: ReconcileGap[] }) => Promise<void>
  now: () => Date
}

export async function runArkReconcile(deps: ArkReconcileDeps): Promise<ArkReconcileSummary> {
  if (!deps.arkUsage) return { skipped: 'not_configured' }
  const { day, from, to } = previousBeijingDay(deps.now())
  const [ark, ours] = await Promise.all([deps.arkUsage(day), ourHourlyImages(deps.db, from, to)])
  const gaps = gapsOf(ark, ours)
  const summary = { day, ark: sum(ark), ours: sum(ours), gaps }
  if (gaps.length) await deps.alert({ kind: 'ark_reconcile', ...summary })
  return summary
}
