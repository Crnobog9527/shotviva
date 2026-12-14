import type { ReactNode } from 'react'

import type { A7sState } from '../analytics/a7s-load'
import type { A7sPoint, A7sSessions, A7sSessionTotals, A7sTop, A7sTotals } from '../analytics/a7s-read'
import type { Range } from '../analytics/range'
import { GROWTH_COPY } from '../growth-ui/copy'
import { usd } from '../orders/money'
import { A7S_COPY as C } from './a7s-copy'
import { DASH, delta, duration, n, pct, pointDelta, type Delta } from './format'
import { BlockFrame, DeltaText, Empty, LinkTabs, MetricLabel } from './parts'

// What the A7s blocks draw from data already read (also what the tests render). Each block says
// why it has no numbers (not connected, failed, still loading) instead of showing zero.

export type Loadable<T> = A7sState<T> | { status: 'loading' }
export const LINKS = [{ href: C.href, label: C.open }]

export function stateText(state: { status: string; code?: string | null }): string | null {
  if (state.status === 'loading') return C.loading
  if (state.status === 'unconfigured') return C.unconfigured.short
  if (state.status !== 'failed') return null
  return state.code === 'dimension_unavailable' || state.code === 'filters_unavailable' ? C.dailyOnly : C.failed
}

export function StateNote({ state }: { state: { status: string; code?: string | null } }) {
  const text = stateText(state)
  return text ? <p role="status" className="rounded-md bg-muted px-4 py-6 text-center text-sm text-muted-foreground">{text}</p> : null
}

// The whole-page notice while A7S_API_KEY is unset.
export function A7sUnconfigured() {
  return (
    <div role="status" className="grid gap-3 rounded-lg border border-dashed border-border p-6">
      <h2 className="font-semibold">{C.unconfigured.title}</h2>
      <p className="text-sm text-muted-foreground">{C.unconfigured.body}</p>
      <ul className="grid gap-1 font-mono text-sm">
        {C.unconfigured.vars.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  )
}

// ---- headline cards ------------------------------------------------------------------------

type Card = { key: keyof typeof C.metrics; value: string; delta: Delta; note?: string | null }

function topCards(top: A7sTop): Card[] {
  const { current: cur } = top
  const was = (key: keyof A7sTotals) => top.previous?.[key] ?? null
  const count = (value: number | null) => (value === null ? DASH : n(value))
  const revenue: Card = top.hasRevenue
    ? { key: 'revenue', value: cur.revenueUsd === null ? DASH : usd.format(cur.revenueUsd), delta: delta(cur.revenueUsd, was('revenueUsd')) }
    : { key: 'revenue', value: DASH, delta: null, note: C.headline.noRevenue }
  return [
    { key: 'visitors', value: n(cur.visitors), delta: delta(cur.visitors, was('visitors')) },
    { key: 'pageviews', value: n(cur.pageviews), delta: delta(cur.pageviews, was('pageviews')) },
    { key: 'aiVisits', value: n(cur.aiVisits), delta: delta(cur.aiVisits, was('aiVisits')) },
    { key: 'aiShare', value: pct(cur.aiShare), delta: pointDelta(cur.aiShare, was('aiShare')) },
    { key: 'aiReferred', value: count(cur.aiReferredVisitors), delta: delta(cur.aiReferredVisitors, was('aiReferredVisitors')) },
    revenue,
  ]
}

function sessionCards(sessions: NonNullable<A7sSessions>): Card[] {
  const { current: cur } = sessions
  const was = (key: keyof A7sSessionTotals) => sessions.previous?.[key] ?? null
  const fixed = (value: number | null) => (value === null ? DASH : value.toFixed(1))
  return [
    { key: 'visits', value: cur.visits === null ? DASH : n(cur.visits), delta: delta(cur.visits, was('visits')) },
    { key: 'viewsPerVisit', value: fixed(cur.viewsPerVisit), delta: delta(cur.viewsPerVisit, was('viewsPerVisit')) },
    { key: 'bounceRate', value: pct(cur.bounceRate), delta: pointDelta(cur.bounceRate, was('bounceRate')) },
    { key: 'visitDuration', value: duration(cur.visitDuration), delta: delta(cur.visitDuration, was('visitDuration')) },
  ]
}

function Cards({ id, cards }: { id: string; cards: Card[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {cards.map((card) => (
        <div key={card.key} className="grid content-start gap-1 rounded-md border border-border p-3">
          <dt>
            <MetricLabel id={`${id}-${card.key}`} metric={C.metrics[card.key]} className="text-sm text-muted-foreground" />
          </dt>
          <dd className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-xl font-semibold tabular-nums">{card.value}</span>
            <DeltaText delta={card.delta} />
          </dd>
          {card.note ? <dd className="text-xs text-muted-foreground">{card.note}</dd> : null}
        </div>
      ))}
    </dl>
  )
}

// Visitors, page views, AI visits and share, AI-referred people and revenue; with `sessions`, the
// visit quality row under them. `footer`: a link (the overview points to the traffic view).
export function A7sHeadline({ range, top, sessions, footer }: { range: Range; top: Loadable<A7sTop>; sessions?: Loadable<A7sSessions>; footer?: ReactNode }) {
  return (
    <BlockFrame title={C.headline.title} desc={C.headline.desc} links={LINKS}>
      {top.status === 'ok' ? (
        <div className="grid gap-2">
          {top.data.previous ? <p className="text-sm text-muted-foreground">{C.compare(GROWTH_COPY.previous[range])}</p> : null}
          <Cards id="a7s-top" cards={topCards(top.data)} />
        </div>
      ) : (
        <StateNote state={top} />
      )}
      {sessions ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold">{C.headline.sessionsTitle}</h3>
          {sessions.status === 'ok' ? (
            sessions.data ? <Cards id="a7s-sessions" cards={sessionCards(sessions.data)} /> : <p className="text-sm text-muted-foreground">{C.headline.sessionsNone}</p>
          ) : (
            <StateNote state={sessions} />
          )}
        </div>
      ) : null}
      {footer}
      <p className="text-xs text-muted-foreground">{C.note}</p>
    </BlockFrame>
  )
}

// ---- trend ---------------------------------------------------------------------------------

export type TrendMetric = 'visitors' | 'pageviews'
export type Tab = { key: string; label: string; href: string }

// Hours show as 「10:00」, days as 「12-14」.
export function bucketLabel(t: string): string {
  const time = /T(\d{2}:\d{2})/.exec(t) ?? / (\d{2}:\d{2})/.exec(t)
  if (time?.[1]) return time[1]
  const day = /^\d{4}-(\d{2}-\d{2})/.exec(t)
  return day?.[1] ?? t
}

// Plain CSS bars like the overview's trend: per bucket, people and AI side by side on one scale.
export function A7sTrend({ range, metric, tabs, state }: { range: Range; metric: TrendMetric; tabs: Tab[]; state: Loadable<A7sPoint[]> }) {
  const metricName = C.trend.metrics[metric]
  return (
    <BlockFrame title={C.trend.title} desc={C.trend.desc(range === 'today')}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <LinkTabs label={C.trend.metricLabel} tabs={tabs} current={metric} />
        <p className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-primary" aria-hidden />{C.trend.human(metricName)}</span>
          <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-muted-foreground/50" aria-hidden />{C.trend.ai}</span>
        </p>
      </div>
      {state.status !== 'ok' ? (
        <StateNote state={state} />
      ) : state.data.length === 0 ? (
        <Empty text={C.trend.empty} />
      ) : (
        <TrendBars points={state.data} metric={metricName} />
      )}
    </BlockFrame>
  )
}

function TrendBars({ points, metric }: { points: A7sPoint[]; metric: string }) {
  const max = Math.max(1, ...points.map((p) => Math.max(p.human, p.ai)))
  const height = (value: number) => `${(value / max) * 100}%`
  return (
    <div className="grid gap-1">
      <ol className="flex h-44 items-end gap-0.5" aria-label={C.trend.title}>
        {points.map((p) => {
          const label = C.trend.point(bucketLabel(p.t), n(p.human), n(p.ai), metric)
          return (
            <li key={p.t} className="flex h-full min-w-0 flex-1 items-end gap-px" title={label} aria-label={label}>
              <div className="flex-1 rounded-t-sm bg-primary" style={{ height: height(p.human) }} />
              <div className="flex-1 rounded-t-sm bg-muted-foreground/50" style={{ height: height(p.ai) }} />
            </li>
          )
        })}
      </ol>
      <div className="flex justify-between font-mono text-xs text-muted-foreground">
        <span>{bucketLabel(points[0]?.t ?? '')}</span>
        <span>{bucketLabel(points.at(-1)?.t ?? '')}</span>
      </div>
    </div>
  )
}

