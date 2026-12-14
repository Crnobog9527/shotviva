import { Suspense, type ReactNode } from 'react'

import { a7sConnected, readA7sBreakdown, readA7sEvents, readA7sReaders, readA7sSessions, readA7sTimeseries, readA7sTop } from '../analytics/a7s-load'
import type { A7sDim } from '../analytics/a7s-read'
import type { Range } from '../analytics/range'
import { A7S_COPY as C } from './a7s-copy'
import { A7sHeadline, A7sTrend, A7sUnconfigured, type TrendMetric } from './a7s-parts'
import { A7sAiBlock, A7sBreakdown, A7sEventsBlock } from './a7s-tables'
import { analyticsHref, type AnalyticsQuery } from './href'

// 「流量」: the A7s dashboard in Chinese, laid out like A7s's own: headline cards and visit quality,
// people vs AI over time, three tabbed breakdowns, what AI reads, and custom events. Each block
// reads A7s on its own (cached about a minute) inside its own Suspense boundary, so one slow or
// failing read never holds back the others. Each breakdown reads only its chosen tab.

const GROUPS = {
  src: { dims: ['source', 'channel', 'campaign'], copy: C.breakdowns.sources },
  pg: { dims: ['page', 'entry_page', 'exit_page'], copy: C.breakdowns.pages },
  geo: { dims: ['country', 'device', 'browser', 'os'], copy: C.breakdowns.places },
} as const satisfies Record<string, { dims: readonly A7sDim[]; copy: { title: string; desc: string; tabs: Record<string, string> } }>

type GroupKey = keyof typeof GROUPS
export type TrafficTabs = { metric: TrendMetric } & Record<GroupKey, A7sDim>

const ROWS = 10
const pick = <T extends string>(value: unknown, allowed: readonly T[]): T => (allowed.includes(value as T) ? (value as T) : (allowed[0] as T))

export function parseTrafficTabs(params: Record<string, string | string[] | undefined>): TrafficTabs {
  return {
    metric: pick(params.metric, ['visitors', 'pageviews'] as const),
    src: pick(params.src, GROUPS.src.dims),
    pg: pick(params.pg, GROUPS.pg.dims),
    geo: pick(params.geo, GROUPS.geo.dims),
  }
}

// The page's URL plus the traffic view's tabs; defaults are left out.
export function trafficHref(query: AnalyticsQuery, tabs: TrafficTabs, patch: Partial<TrafficTabs> = {}): string {
  const next = { ...tabs, ...patch }
  const base = analyticsHref({ ...query, view: 'traffic' })
  const params = new URLSearchParams(base.split('?')[1] ?? '')
  if (next.metric !== 'visitors') params.set('metric', next.metric)
  for (const key of Object.keys(GROUPS) as GroupKey[]) if (next[key] !== GROUPS[key].dims[0]) params.set(key, next[key])
  return `/admin/analytics?${params.toString()}`
}

function Block({ fallback, children, keyed }: { fallback: ReactNode; children: ReactNode; keyed: string }) {
  return (
    <Suspense key={keyed} fallback={fallback}>
      {children}
    </Suspense>
  )
}

async function Headline({ range }: { range: Range }) {
  const [top, sessions] = await Promise.all([readA7sTop(range), readA7sSessions(range)])
  return <A7sHeadline range={range} top={top} sessions={sessions} />
}

async function Trend({ range, metric, tabs }: { range: Range; metric: TrendMetric; tabs: Parameters<typeof A7sTrend>[0]['tabs'] }) {
  return <A7sTrend range={range} metric={metric} tabs={tabs} state={await readA7sTimeseries(range, metric)} />
}

async function Breakdown({ range, group, dim, tabs }: { range: Range; group: GroupKey; dim: A7sDim; tabs: Parameters<typeof A7sBreakdown>[0]['tabs'] }) {
  const copy = GROUPS[group].copy
  const state = await readA7sBreakdown(range, { dim, limit: ROWS, lens: 'human' })
  return <A7sBreakdown title={copy.title} desc={copy.desc} dim={dim} tabs={tabs} state={state} />
}

async function Ai({ range }: { range: Range }) {
  const [readers, pages] = await Promise.all([readA7sReaders(range), readA7sBreakdown(range, { dim: 'page', limit: ROWS, lens: 'ai', orderBy: 'aiVisits' })])
  return <A7sAiBlock readers={readers} pages={pages} />
}

async function Events({ range }: { range: Range }) {
  return <A7sEventsBlock state={await readA7sEvents(range)} />
}

const loading = { status: 'loading' } as const

export function A7sTrafficView({ query, tabs }: { query: AnalyticsQuery; tabs: TrafficTabs }) {
  if (!a7sConnected()) return <A7sUnconfigured />
  const range = query.range
  const metricTabs = (['visitors', 'pageviews'] as const).map((metric) => ({ key: metric, label: C.trend.metrics[metric], href: trafficHref(query, tabs, { metric }) }))
  const groupTabs = (group: GroupKey) =>
    GROUPS[group].dims.map((dim) => ({ key: dim, label: (GROUPS[group].copy.tabs as Record<string, string>)[dim] ?? dim, href: trafficHref(query, tabs, { [group]: dim }) }))
  return (
    <div className="grid min-w-0 gap-6">
      <Block keyed={`top-${range}`} fallback={<A7sHeadline range={range} top={loading} sessions={loading} />}>
        <Headline range={range} />
      </Block>
      <Block keyed={`trend-${range}-${tabs.metric}`} fallback={<A7sTrend range={range} metric={tabs.metric} tabs={metricTabs} state={loading} />}>
        <Trend range={range} metric={tabs.metric} tabs={metricTabs} />
      </Block>
      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        {(['src', 'pg'] as const).map((group) => (
          <Block
            key={group}
            keyed={`${group}-${range}-${tabs[group]}`}
            fallback={<A7sBreakdown title={GROUPS[group].copy.title} desc={GROUPS[group].copy.desc} dim={tabs[group]} tabs={groupTabs(group)} state={loading} />}
          >
            <Breakdown range={range} group={group} dim={tabs[group]} tabs={groupTabs(group)} />
          </Block>
        ))}
      </div>
      <Block keyed={`geo-${range}-${tabs.geo}`} fallback={<A7sBreakdown title={GROUPS.geo.copy.title} desc={GROUPS.geo.copy.desc} dim={tabs.geo} tabs={groupTabs('geo')} state={loading} />}>
        <Breakdown range={range} group="geo" dim={tabs.geo} tabs={groupTabs('geo')} />
      </Block>
      <Block keyed={`ai-${range}`} fallback={<A7sAiBlock readers={loading} pages={loading} />}>
        <Ai range={range} />
      </Block>
      <Block keyed={`events-${range}`} fallback={<A7sEventsBlock state={loading} />}>
        <Events range={range} />
      </Block>
    </div>
  )
}
