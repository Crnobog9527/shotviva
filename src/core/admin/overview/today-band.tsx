import Link from 'next/link'

import { createAdminSupabase } from '@/core/auth'
import { logger } from '@/core/logger'

import { formatBeijing } from '../shell/format'
import { BandError } from './band-error'
import { OVERVIEW_COPY } from './copy'
import { buildTodayItems, type TodayItem } from './today'
import { loadTodayCounts, type TodayFlags } from './today-read'

const COPY = OVERVIEW_COPY.today

function TodayCard({ item }: { item: TodayItem }) {
  const unknown = item.count === null
  const hint = unknown ? COPY.unknownHint : item.key === 'disputes' || item.key === 'overdue-tickets' ? COPY.hints[item.key] : null
  return (
    <Link
      href={item.href}
      className={`rounded-lg border p-3 transition-colors hover:bg-muted/50 ${unknown ? 'border-dashed border-border' : 'border-destructive/60'}`}
    >
      <p className="text-xs text-muted-foreground">{COPY.labels[item.key]}</p>
      <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${unknown ? 'text-muted-foreground' : 'text-destructive'}`}>
        {unknown ? COPY.unknown : item.count}
      </p>
      {item.dueBy ? <p className="mt-1 text-xs text-muted-foreground">{COPY.dueBy(formatBeijing(item.dueBy) ?? item.dueBy)}</p> : null}
      {hint ? <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{hint}</p> : null}
    </Link>
  )
}

async function readItems(flags: TodayFlags): Promise<TodayItem[] | null> {
  try {
    return buildTodayItems(await loadTodayCounts(createAdminSupabase(), flags))
  } catch (error) {
    logger.error('admin.workbench.today.failed', { error })
    return null
  }
}

// Band ①: only what has something to do, each card a link to the place that handles it.
export async function TodayBand({ flags }: { flags: TodayFlags }) {
  const items = await readItems(flags)
  if (!items) return <BandError name={OVERVIEW_COPY.band.names.today} />
  return (
    <section className="grid gap-2" aria-label={COPY.title}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-base font-semibold">{COPY.title}</h2>
        <p className="text-xs text-muted-foreground">{COPY.note}</p>
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{COPY.empty}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {items.map((item) => <TodayCard key={item.key} item={item} />)}
        </div>
      )}
    </section>
  )
}
