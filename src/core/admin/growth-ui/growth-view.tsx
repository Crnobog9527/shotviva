import { Suspense, type ReactNode } from 'react'

import type { Block } from '../analytics/load'
import type { Range } from '../analytics/range'
import type { A7sState } from '../analytics/a7s-load'
import type { A7sTop } from '../analytics/a7s-read'
import { A7sHeadline } from '../analytics-ui/a7s-parts'
import { A7S_COPY } from '../analytics-ui/a7s-copy'
import { AnalyticsLink } from '../analytics-ui/analytics-link'
import { analyticsHref } from '../analytics-ui/href'
import { overviewEnd, readGrowth, readOverviewA7s, readPeople, readSources, type PeopleBlock, type SourcesBlock } from '../growth/load'
import type { GrowthStats } from '../growth/stats'
import { GROWTH_COPY as COPY } from './copy'
import { FunnelSection } from './funnel-section'
import { Headline } from './headline'
import { a7sInUse, type A7sTopState, type PeopleState } from './people-state'
import { RevenueSection } from './revenue-section'
import { SectionError } from './section'
import { SourcesSection, type SourcesState } from './sources-section'

// 「总览」 (ARCHITECTURE §16.2b). The database half renders as soon as it is read; PostHog's
// numbers have their own Suspense boundary, so a slow PostHog (up to its timeout) never holds back
// sign-ups or revenue. Both halves use one end time (overviewEnd). While PostHog is off, A7s
// stands in for visitors and adds its headline cards (the full A7s view is 「流量」); its read
// starts first and streams in on its own.
export function GrowthView({ range }: { range: Range }) {
  const end = overviewEnd()
  return (
    <Suspense key={range} fallback={<GrowthSkeleton />}>
      <GrowthLoader range={range} end={end} />
    </Suspense>
  )
}

async function GrowthLoader({ range, end }: { range: Range; end: number }) {
  const a7s = readOverviewA7s(range)
  const db = await readGrowth(range, end)
  if (db.status !== 'ok') return <SectionError title={COPY.funnel.title} />
  const people = readPeople(range, end, db.data)
  const sources = readSources(range, end, db.data)
  const current = db.data.periods.current
  const loading = { status: 'loading' } as const
  const fallback = <PeopleParts range={range} db={db.data} state={loading} a7s={a7s ? loading : null} />
  return (
    <GrowthLayout
      db={db.data}
      a7s={
        a7s ? (
          <Suspense fallback={<A7sSummary range={range} top={loading} />}>
            <A7sLoaded range={range} top={a7s} />
          </Suspense>
        ) : null
      }
      sources={
        <Suspense fallback={<SourcesSection db={current} state={{ status: 'loading' }} />}>
          <SourcesLoaded db={current} sources={sources} />
        </Suspense>
      }
    >
      <Suspense fallback={fallback}>
        <PeopleLoaded range={range} db={db.data} people={people} a7s={a7s} />
      </Suspense>
    </GrowthLayout>
  )
}

async function SourcesLoaded({ db, sources }: { db: GrowthStats['periods']['current']; sources: Promise<SourcesBlock> }) {
  return <SourcesSection db={db} state={await sources} />
}

type PeopleLoadedProps = { range: Range; db: GrowthStats; people: Promise<PeopleBlock>; a7s: Promise<A7sState<A7sTop>> | null }

async function PeopleLoaded({ range, db, people, a7s }: PeopleLoadedProps) {
  const [state, visitors] = await Promise.all([people, a7s])
  return <PeopleParts range={range} db={db} state={state} a7s={visitors} />
}

async function A7sLoaded({ range, top }: { range: Range; top: Promise<A7sState<A7sTop>> }) {
  return <A7sSummary range={range} top={await top} />
}

// A7s's headline cards with a link to the full 「流量」 view.
function A7sSummary({ range, top }: { range: Range; top: A7sTopState }) {
  const footer = (
    <AnalyticsLink href={analyticsHref({ view: 'traffic', range, dim: 'none', sort: 'views' })} className="text-sm text-primary underline-offset-4 hover:underline">
      {COPY.trafficLink}
    </AnalyticsLink>
  )
  return <A7sHeadline range={range} top={top} footer={top.status === 'unconfigured' ? <p className="text-sm">{A7S_COPY.unconfigured.short}</p> : footer} />
}

// Everything that shows a visitor number: the scope note, the headline and the funnel. Visitors
// are PostHog's, or A7s's while PostHog is off (a7s is null while PostHog is read).
function PeopleParts({ range, db, state, a7s }: { range: Range; db: GrowthStats; state: PeopleState; a7s: A7sTopState | null }) {
  const viaA7s = a7sInUse(state, a7s)
  const status = viaA7s ? COPY.freshnessA7s : state.status === 'unconfigured' ? COPY.unconfigured : state.status === 'error' ? `PostHog ${COPY.unavailable}。` : null
  return (
    <>
      <div className="grid gap-1 text-sm text-muted-foreground">
        <p>{COPY.scope(db.admin_ids.length)}</p>
        <p>{status ?? COPY.freshness}</p>
      </div>
      <Headline range={range} db={db} people={state} a7s={a7s} />
      <FunnelSection range={range} db={db.periods.current} state={state} a7s={a7s} />
    </>
  )
}

// Headline and funnel, then A7s's cards (PostHog off), then where people come from, then
// revenue; the PostHog and A7s parts load independently and never hold back revenue.
function GrowthLayout({ db, children, a7s, sources }: { db: GrowthStats; children: ReactNode; a7s?: ReactNode; sources: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-6">
      {children}
      {a7s}
      {sources}
      <RevenueSection db={db.periods.current} />
    </div>
  )
}

// Synchronous composition with both halves already read (tests).
type PanelProps = { range: Range; db: Block<GrowthStats>; people: PeopleState; sources?: SourcesState; a7s?: A7sTopState | null }
export function GrowthPanel({ range, db, people, sources = { status: 'loading' }, a7s = null }: PanelProps) {
  if (db.status !== 'ok') return <SectionError title={COPY.funnel.title} />
  return (
    <GrowthLayout
      db={db.data}
      a7s={a7s ? <A7sSummary range={range} top={a7s} /> : null}
      sources={<SourcesSection db={db.data.periods.current} state={sources} />}
    >
      <PeopleParts range={range} db={db.data} state={people} a7s={a7s} />
    </GrowthLayout>
  )
}

function GrowthSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-6">
      <div className="h-24 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
      <div className="h-80 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
      <div className="h-64 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
    </div>
  )
}
