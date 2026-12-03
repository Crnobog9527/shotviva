import Link from 'next/link'
import { Suspense } from 'react'

import { MetricLabel } from '../analytics-ui/parts'
import { n, pct } from '../analytics-ui/format'
import { RANGES, type Range } from '../analytics/range'
import { logger } from '@/core/logger'
import { overviewEnd, readGrowth, readOverviewPvuv, readPeople, readSources } from '../growth/load'
import type { GrowthPeriod } from '../growth/stats'
import { funnelIsEmpty, trafficFunnel, type TrafficStep } from '../growth/traffic-funnel'
import { GROWTH_COPY } from './copy'
import { visitorsMissingText, visitorsOf } from './people-state'
import { Section } from './section'
import { SourcesSection } from './sources-section'
import { TRAFFIC_COPY as COPY } from './traffic-copy'

function RangeLinks({ range }: { range: Range }) {
  return (
    <nav aria-label={COPY.title} className="flex gap-2 text-sm">
      {RANGES.map((key) => (
        <Link key={key} href={key === '7d' ? '/admin' : `/admin?range=${key}`} aria-current={key === range ? 'page' : undefined}
          className={`rounded-full border px-3 py-1 ${key === range ? 'border-primary text-foreground' : 'border-border text-muted-foreground hover:bg-muted/50'}`}>
          {COPY.ranges[key]}
        </Link>
      ))}
    </nav>
  )
}

function StepRow({ step }: { step: TrafficStep }) {
  const help = (step.key === 'visitors' ? GROWTH_COPY.funnel.visitors : GROWTH_COPY.funnel.steps[step.key]).help
  const notes = [step.share !== null ? `${COPY.ofPrevious} ${pct(step.share)}` : null, step.lost > 0 ? COPY.lost(n(step.lost)) : null].filter(Boolean)
  return (
    <li className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-4">
        <MetricLabel id={`traffic-step-${step.key}`} metric={{ label: COPY.steps[step.key], help }} className="text-sm" />
        <span className="font-mono text-lg font-semibold tabular-nums">{step.count === null ? '—' : n(step.count)}</span>
      </div>
      {notes.length ? <p className="text-xs text-muted-foreground tabular-nums">{notes.join(' · ')}</p> : null}
    </li>
  )
}

async function SourcesLoaded({ range, end, db, current }: { range: Range; end: number; db: Parameters<typeof readSources>[2]; current: GrowthPeriod }) {
  return <SourcesSection db={current} state={await readSources(range, end, db)} />
}

type Loaded = { steps: TrafficStep[]; why: string | null; db: Parameters<typeof readSources>[2]; end: number }

async function readTraffic(range: Range): Promise<Loaded | null> {
  const end = overviewEnd()
  const pvuv = readOverviewPvuv(range)
  const db = await readGrowth(range, end)
  if (db.status !== 'ok') return null
  const [people, pvuvOverview] = await Promise.all([readPeople(range, end, db.data), pvuv?.overview ?? null])
  const visitors = visitorsOf(people, pvuvOverview)
  const why = visitors ? null : visitorsMissingText(people, pvuvOverview)
  return { steps: trafficFunnel(db.data.periods.current, visitors?.current ?? null), why, db: db.data, end }
}

// Band ③: one funnel and one source table for the chosen range; 「查看明细」 opens the full
// 流量与转化 page, which keeps every older view.
export async function TrafficBand({ range }: { range: Range }) {
  let data: Loaded | null = null
  try {
    data = await readTraffic(range)
  } catch (error) {
    logger.error('admin.workbench.traffic.failed', { error })
  }
  return (
    <section className="grid gap-3" aria-label={COPY.title}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-base font-semibold">{COPY.title}</h2>
        <RangeLinks range={range} />
        <Link href={`/admin/analytics?range=${range}`} className="ml-auto text-sm text-primary underline-offset-4 hover:underline">{COPY.detail}</Link>
      </div>
      {data ? <TrafficBody range={range} data={data} /> : <p role="alert" className="rounded-lg border border-destructive/60 px-4 py-3 text-sm">{COPY.error}</p>}
    </section>
  )
}

function TrafficBody({ range, data }: { range: Range; data: Loaded }) {
  const current = data.db.periods.current
  return (
    <>
      <Section title={COPY.funnelTitle} desc={COPY.desc}>
        {data.why ? <p className="text-sm text-muted-foreground">{COPY.noVisitors(data.why)}</p> : null}
        {funnelIsEmpty(data.steps) ? (
          <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{COPY.empty}</p>
        ) : (
          <ol className="grid gap-3" aria-label={COPY.funnelTitle}>
            {data.steps.filter((step) => step.key !== 'visitors' || step.count !== null).map((step) => <StepRow key={step.key} step={step} />)}
          </ol>
        )}
      </Section>
      <Suspense fallback={<SourcesSection db={current} state={{ status: 'loading' }} />}>
        <SourcesLoaded range={range} end={data.end} db={data.db} current={current} />
      </Suspense>
    </>
  )
}
