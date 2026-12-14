import type { Metadata } from 'next'

import {
  A7sFunnelsView,
  A7sTrafficView,
  a7sConnected,
  AdminPage,
  ANALYTICS_COPY,
  cheapestCreditUsd,
  DetailsView,
  InsightsPanel,
  GrowthView,
  parseFunnelDim,
  parsePageSort,
  parseRange,
  parseTrafficTabs,
  parseView,
  posthogOn,
  PostHogOff,
  posthogProjectId,
  RangeTabs,
  ViewTabs,
} from '@/core/admin'
import { requireAdmin } from '@/core/auth'
import { signupGiftCreditsForSite } from '@/site/billing/signup-gift'
import { site } from '@/site/site.config'

// The proxy and layout 404 non-admins. Check again before starting any analytics reads.
export const instant = false

export const metadata: Metadata = { title: ANALYTICS_COPY.title }

// 「总览」 (ARCHITECTURE §16.2b) by default; 「流量」 is the A7s dashboard; 「漏斗」 and 「模板」 (§16.2c)
// with their own date filters (while PostHog is off, 「漏斗」 shows A7s's event funnels for the
// page's range); the T74 blocks (§16.2a) under 「明细」.
type Query = { view: ReturnType<typeof parseView>; range: ReturnType<typeof parseRange>; dim: ReturnType<typeof parseFunnelDim>; sort: ReturnType<typeof parsePageSort> }
type Params = Awaited<PageProps<'/[locale]/admin/analytics'>['searchParams']>

// PostHog switched off (2026-11-21): traffic numbers come from A7s; 「漏斗」 then shows A7s's funnels.
async function ViewBody({ query, params, off }: { query: Query; params: Params; off: boolean }) {
  if (query.view === 'overview') return <GrowthView range={query.range} />
  if (query.view === 'traffic') return <A7sTrafficView query={query} tabs={parseTrafficTabs(params)} />
  if (query.view === 'funnel' && off) return <A7sFunnelsView range={query.range} />
  if (query.view === 'funnel' || query.view === 'templates') {
    return off ? null : <InsightsPanel view={query.view} params={params} creditUsd={cheapestCreditUsd(site.billing.products)} />
  }
  return <DetailsView query={query} projectId={posthogProjectId()} posthog={!off} giftCredits={await signupGiftCreditsForSite()} />
}

export default async function AdminAnalyticsPage({ searchParams }: PageProps<'/[locale]/admin/analytics'>) {
  await requireAdmin()
  const params = await searchParams
  const query: Query = { view: parseView(params.view), range: parseRange(params.range), dim: parseFunnelDim(params.dim), sort: parsePageSort(params.sort) }
  const off = !posthogOn()
  const ownDates = (query.view === 'funnel' && !off) || query.view === 'templates'
  return (
    <AdminPage title={ANALYTICS_COPY.title} actions={ownDates ? undefined : <RangeTabs query={query} />}>
      <div className="grid min-w-0 gap-6">
        <ViewTabs query={query} />
        {off && query.view !== 'traffic' ? <PostHogOff a7s={a7sConnected()} /> : null}
        <ViewBody query={query} params={params} off={off} />
      </div>
    </AdminPage>
  )
}
