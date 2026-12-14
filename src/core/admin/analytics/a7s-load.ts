import 'server-only'

import { cacheLife } from 'next/cache'

import { logger } from '../../logger'
import { a7sReadConfig } from './access'
import { buildFunnels, HOME_PAGES, PRICING_PAGES, type FunnelReport } from './a7s-funnels'
import {
  a7sAiReaders,
  a7sBreakdown,
  a7sSessions,
  a7sSiteId,
  a7sTimeseries,
  a7sTop,
  A7sReadError,
  type A7sAccess,
  type A7sBreakdownQuery,
  type A7sFilter,
  type A7sMetric,
  type A7sPeriod,
  type A7sPoint,
  type A7sReader,
  type A7sRow,
  type A7sSessions,
  type A7sTop,
} from './a7s-read'
import type { Range } from './range'

// Every A7s read of the admin (「流量与转化」 and the 工作台's traffic band). Each read is cached on
// its own for about a minute (A7s allows 60 requests per 10 seconds and 600 an hour per key, and
// its own answers are reusable for 30 seconds), so the views that share a read (the overview's
// visitors and the traffic view's headline) cost one request. A failure throws inside the cache,
// so it is not kept, and becomes 'failed' for that read only; no key is 'unconfigured'. Ranges are
// A7s's named periods, which are days in the A7s site's time zone (today, and 7 / 30 days ending
// today), the same shape as the page's Beijing-day windows.

export type A7sState<T> = { status: 'unconfigured' } | { status: 'failed'; code: string | null } | { status: 'ok'; data: T }

export const A7S_PERIOD: Record<Range, A7sPeriod> = { today: 'today', '7d': '7d', '30d': '30d' }

function profile() {
  cacheLife({ stale: 60, revalidate: 60, expire: 300 })
}

// The site id is either configured or looked up once from /api/sites and kept for hours.
async function cachedSiteId(): Promise<string> {
  'use cache'
  cacheLife({ stale: 3600, revalidate: 3600, expire: 86_400 })
  const config = a7sReadConfig()
  if (!config) throw new A7sReadError(null, 'unconfigured')
  return a7sSiteId(config.key)
}

async function access(): Promise<A7sAccess> {
  const config = a7sReadConfig()
  if (!config) throw new A7sReadError(null, 'unconfigured')
  return { key: config.key, siteId: config.siteId ?? (await cachedSiteId()) }
}

async function cachedTop(range: Range, filters: readonly A7sFilter[]): Promise<A7sTop> {
  'use cache'
  profile()
  return a7sTop(await access(), { period: A7S_PERIOD[range], filters })
}

async function cachedSessions(range: Range): Promise<A7sSessions> {
  'use cache'
  profile()
  return a7sSessions(await access(), A7S_PERIOD[range])
}

async function cachedTimeseries(range: Range, metric: A7sMetric): Promise<A7sPoint[]> {
  'use cache'
  profile()
  return a7sTimeseries(await access(), { period: A7S_PERIOD[range], metric })
}

type BreakdownOptions = Omit<A7sBreakdownQuery, 'period'>

async function cachedBreakdown(range: Range, query: BreakdownOptions): Promise<A7sRow[]> {
  'use cache'
  profile()
  return a7sBreakdown(await access(), { ...query, period: A7S_PERIOD[range] })
}

async function cachedReaders(range: Range): Promise<A7sReader[]> {
  'use cache'
  profile()
  return a7sAiReaders(await access(), A7S_PERIOD[range])
}

// A7s's error code from a failure; the message carries it too, in case the cache re-created the error.
function codeOf(error: unknown): string | null {
  if (error instanceof A7sReadError) return error.code
  const match = error instanceof Error ? /\(HTTP \d+ ([a-z_]+)\)/.exec(error.message) : null
  return match?.[1] ?? null
}

async function settle<T>(name: string, read: () => Promise<T>): Promise<A7sState<T>> {
  if (!a7sReadConfig()) return { status: 'unconfigured' }
  try {
    return { status: 'ok', data: await read() }
  } catch (error) {
    const code = codeOf(error)
    logger.warn('admin.a7s.read_failed', { read: name, code, status: error instanceof A7sReadError ? error.status : null })
    return { status: 'failed', code }
  }
}

export const a7sConnected = (): boolean => a7sReadConfig() !== null

export function readA7sTop(range: Range): Promise<A7sState<A7sTop>> {
  return settle('top', () => cachedTop(range, []))
}

export function readA7sSessions(range: Range): Promise<A7sState<A7sSessions>> {
  return settle('sessions', () => cachedSessions(range))
}

export function readA7sTimeseries(range: Range, metric: A7sMetric): Promise<A7sState<A7sPoint[]>> {
  return settle(`timeseries.${metric}`, () => cachedTimeseries(range, metric))
}

export function readA7sBreakdown(range: Range, query: BreakdownOptions): Promise<A7sState<A7sRow[]>> {
  return settle(`breakdown.${query.dim}`, () => cachedBreakdown(range, query))
}

export function readA7sReaders(range: Range): Promise<A7sState<A7sReader[]>> {
  return settle('ai-readers', () => cachedReaders(range))
}

// All custom events with their visitors; shared by the events table, the funnels and the
// template collection block.
export const EVENTS_QUERY: BreakdownOptions = { dim: 'event', limit: 100 }
export function readA7sEvents(range: Range): Promise<A7sState<A7sRow[]>> {
  return readA7sBreakdown(range, EVENTS_QUERY)
}

const pageFilters = (pages: readonly string[]): A7sFilter[] => pages.map((page) => `page:is:${page}` as A7sFilter)

// The four funnels: one event breakdown and the people on the home pages and on pricing (several
// `is` filters on one dimension match any of them, so each person counts once). The events read
// failing fails the funnels; a page read failing leaves only that step without a number.
export async function readA7sFunnels(range: Range): Promise<A7sState<FunnelReport[]>> {
  const [events, home, pricing] = await Promise.all([
    readA7sEvents(range),
    settle('top.home', () => cachedTop(range, pageFilters(HOME_PAGES))),
    settle('top.pricing', () => cachedTop(range, pageFilters(PRICING_PAGES))),
  ])
  if (events.status !== 'ok') return events
  const visitors = (state: A7sState<A7sTop>) => (state.status === 'ok' ? state.data.current.visitors : null)
  return { status: 'ok', data: buildFunnels({ events: events.data, home: visitors(home), pricing: visitors(pricing) }) }
}
