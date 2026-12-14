import { DEFAULT_RANGE, type Range } from '../analytics/range'
import { parseFunnelDim, type FunnelDim } from '../analytics/funnel-options'
import type { PageSort } from '../analytics/pages'

// The page's state lives in the URL (view, range, funnel dimension, page sort); defaults are left
// out. 「总览」 is the default view; 「流量」 is the A7s dashboard (its tabs: a7s-traffic.tsx); 「漏斗」 and 「模板」 (§16.2c) carry their own filters in the
// URL (insights-ui/query.ts); the old blocks are 「明细」 (ARCHITECTURE §16.2b).
export const VIEWS = ['overview', 'traffic', 'funnel', 'templates', 'details'] as const
export type AnalyticsView = (typeof VIEWS)[number]
export type AnalyticsQuery = { view: AnalyticsView; range: Range; dim: FunnelDim; sort: PageSort }

export function parseView(value: unknown): AnalyticsView {
  return (VIEWS as readonly unknown[]).includes(value) ? (value as AnalyticsView) : 'overview'
}

export function analyticsHref(query: AnalyticsQuery, patch: Partial<AnalyticsQuery> = {}, hash = ''): string {
  const next = { ...query, ...patch }
  const params = new URLSearchParams()
  if (next.view !== 'overview') params.set('view', next.view)
  if (next.range !== DEFAULT_RANGE) params.set('range', next.range)
  if (next.dim !== 'none') params.set('dim', next.dim)
  if (next.sort !== 'views') params.set('sort', next.sort)
  const search = params.toString()
  return `/admin/analytics${search ? `?${search}` : ''}${hash}`
}

// Only copy the dimension and locale. URL parameters unrelated to analytics may be sensitive.
export function liveAnalyticsHref(href: string, pathname: string | null, currentDim?: string | null): string {
  const url = new URL(href, 'https://shotviva.com')
  if (pathname === '/zh/admin/analytics') url.pathname = pathname
  if (currentDim !== undefined) {
    const dim = parseFunnelDim(currentDim)
    if (dim !== 'none') url.searchParams.set('dim', dim)
    else url.searchParams.delete('dim')
  }
  return url.pathname + url.search + url.hash
}
