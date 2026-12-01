import { BOARD_COPY } from './board-copy'
import { usdTotal } from './cost-format'
import { type JobFilters } from './filters'
import type { JobsSummary } from './summary'

const COPY = BOARD_COPY.summary

export const EXPORT_MAX = 5000

// The query string of the current filters (no cursor): the CSV export reads the same set.
export function exportHref(filters: JobFilters): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (key !== 'cursor' && value) params.set(key, value)
  const query = params.toString()
  return query ? `/api/admin/jobs-export?${query}` : '/api/admin/jobs-export'
}

function Figure({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="grid gap-0.5" title={hint}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`font-mono text-lg tabular-nums ${tone ?? ''}`}>{value}</dd>
    </div>
  )
}

// The filtered set at a glance, over all its pages: how big it is before acting on it.
export function JobsSummaryBar({ summary, filters }: { summary: JobsSummary; filters: JobFilters }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-border px-4 py-3">
      <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3 lg:flex lg:gap-10">
        <Figure label={COPY.jobs} value={String(summary.jobs)} />
        <Figure label={COPY.credits} value={String(summary.credits)} hint={COPY.creditsHint} />
        <Figure label={COPY.cost} value={usdTotal.format(summary.costUsd)} />
        <Figure label={COPY.failed} value={String(summary.failed)} tone={summary.failed > 0 ? 'text-destructive' : undefined} />
        <Figure label={COPY.compensated} value={COPY.compensatedLine(summary.compensated, summary.compensatedCredits)} />
      </dl>
      <a href={exportHref(filters)} className="text-sm text-primary hover:underline" title={COPY.exportHint(EXPORT_MAX)} download>
        {COPY.export}
      </a>
    </div>
  )
}
