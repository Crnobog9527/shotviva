import { Suspense } from 'react'

import type { FunnelReport, FunnelStep } from '../analytics/a7s-funnels'
import { a7sConnected, readA7sFunnels } from '../analytics/a7s-load'
import type { Range } from '../analytics/range'
import { A7S_COPY } from './a7s-copy'
import { stateText, A7sUnconfigured, type Loadable } from './a7s-parts'
import { AnalyticsLink } from './analytics-link'
import { n, pct, DASH } from './format'
import { analyticsHref } from './href'
import { BlockFrame, Empty, MetricLabel } from './parts'

const C = A7S_COPY.funnels

// One row per step: label, people, the share of the step before, and a bar against the largest step.
function StepRows({ id, steps }: { id: string; steps: readonly FunnelStep[] }) {
  const max = Math.max(1, ...steps.map((step) => step.visitors ?? 0))
  return (
    <ol className="grid gap-3">
      {steps.map((step, i) => (
        <li key={`${i}-${step.key}`} className="grid gap-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <MetricLabel id={`${id}-${i}`} metric={C.steps[step.key as keyof typeof C.steps] ?? { label: step.key, help: step.key }} className="font-medium" />
            <span className="font-mono tabular-nums">
              {step.visitors === null ? DASH : n(step.visitors)}
              {step.ofPrevious === null ? null : <span className="text-xs text-muted-foreground"> {C.ofPrevious(pct(step.ofPrevious))}</span>}
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(((step.visitors ?? 0) / max) * 100, step.visitors ? 1 : 0)}%` }} />
          </div>
        </li>
      ))}
    </ol>
  )
}

// The four funnels from data already read (also what the tests render).
export function A7sFunnelsPanel({ range, state }: { range: Range; state: Loadable<FunnelReport[]> }) {
  const links = [{ href: A7S_COPY.href, label: A7S_COPY.open }]
  const intro = (
    <p className="text-sm text-muted-foreground">
      {C.desc} {C.dbNote}
      <AnalyticsLink href={analyticsHref({ view: 'overview', range, dim: 'none', sort: 'views' })} className="text-primary underline-offset-4 hover:underline">
        {C.dbLink}
      </AnalyticsLink>
    </p>
  )
  if (state.status !== 'ok') {
    return (
      <BlockFrame title={C.title} desc={C.desc} links={links}>
        <p role="status" className="rounded-md bg-muted px-4 py-6 text-center text-sm text-muted-foreground">{stateText(state)}</p>
      </BlockFrame>
    )
  }
  return (
    <div className="grid min-w-0 gap-6">
      {intro}
      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        {state.data.map((report, i) => (
          <BlockFrame key={report.key} title={C.names[report.key]} desc={C.descs[report.key]} links={i === 0 ? links : []}>
            {report.steps.every((step) => !step.visitors) ? <Empty text={C.empty} /> : <StepRows id={`a7s-funnel-${report.key}`} steps={report.steps} />}
          </BlockFrame>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{A7S_COPY.note}</p>
    </div>
  )
}

async function Loaded({ range }: { range: Range }) {
  return <A7sFunnelsPanel range={range} state={await readA7sFunnels(range)} />
}

// 「漏斗」 while PostHog is off: the four planned funnels as A7s event counts for the page's range.
export function A7sFunnelsView({ range }: { range: Range }) {
  if (!a7sConnected()) return <A7sUnconfigured />
  return (
    <Suspense key={range} fallback={<A7sFunnelsPanel range={range} state={{ status: 'loading' }} />}>
      <Loaded range={range} />
    </Suspense>
  )
}
