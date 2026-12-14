import { z } from 'zod'

// A7s's Stats API (https://a7s.ai/docs/api.md, read 2026-12-14): GET /api/sites lists the
// workspace's sites; GET /api/sites/{site_id}/stats/{name} answers { data, meta } for top,
// sessions, timeseries, breakdown and ai-readers, with `Authorization: Bearer <workspace read
// key>`. Dates are days in the site's time zone. A refusal is { error: { code, message } }. Plain
// fetch, so tests inject a fake; the key is only ever in the Authorization header.

export const A7S_API = 'https://a7s.ai'
export const A7S_DASHBOARD = 'https://a7s.ai/dashboard'
// The public site key (s_…) the browser tag carries; /api/sites is searched for it when
// A7S_SITE_ID is not set.
export const A7S_SITE_KEY = 's_x3zvveai'
export const A7S_DOMAIN = 'shotviva.com'
const TIMEOUT_MS = 5_000

export type A7sAccess = { key: string; siteId: string }
export type A7sPeriod = 'today' | '7d' | '30d'
export type A7sLens = 'all' | 'human' | 'ai'
export type A7sFilter = `${string}:${'is' | 'is_not' | 'contains' | 'is_not_contains'}:${string}`

// Thrown so a failure is never mistaken for zero. Carries the HTTP status and A7s's stable error
// code (e.g. dimension_unavailable), never the key.
export class A7sReadError extends Error {
  constructor(
    readonly status: number | null,
    readonly code: string | null = null,
  ) {
    super(`a7s read failed${status === null ? '' : ` (HTTP ${status}${code ? ` ${code}` : ''})`}`)
    this.name = 'A7sReadError'
  }
}

type Fetch = typeof fetch
type Params = [string, string][]

const refusal = z.object({ error: z.object({ code: z.string() }).loose() }).loose()

// One GET. Network errors, timeouts, HTTP errors and bodies that are not JSON all throw A7sReadError.
export async function a7sGet(key: string, path: string, params: Params, fetcher: Fetch = fetch): Promise<unknown> {
  const url = new URL(path, A7S_API)
  for (const [name, value] of params) url.searchParams.append(name, value)
  let response: Response
  try {
    response = await fetcher(url, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' })
  } catch {
    throw new A7sReadError(null)
  }
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const parsed = refusal.safeParse(body)
    throw new A7sReadError(response.status, parsed.success ? parsed.data.error.code.slice(0, 64) : null)
  }
  if (body === null) throw new A7sReadError(response.status)
  return body
}

const envelope = z.object({ data: z.unknown() }).loose()

function dataOf(body: unknown): unknown {
  const parsed = envelope.safeParse(body)
  if (!parsed.success) throw new A7sReadError(null)
  return parsed.data.data
}

// Lists are documented as arrays; a { rows } / { points } wrapper is read the same way.
function listOf(data: unknown, wrapper: string): unknown[] {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>)[wrapper])) return (data as Record<string, unknown[]>)[wrapper] as unknown[]
  throw new A7sReadError(null)
}

const count = z.number().finite().nonnegative()
const maybeCount = count.nullable().optional().catch(null)
const share = z.number().finite().min(0).max(1).nullable().optional().catch(null)

// ---- sites ---------------------------------------------------------------------------------

const siteRow = z.object({ id: z.string().min(1), domain: z.string().nullable().optional() }).loose()

// The site with our public key in any of its fields (publicKey, key, siteKey…), else the one on
// our domain, else the only site of the workspace. Null when none fits.
export function pickSiteId(data: unknown, siteKey = A7S_SITE_KEY, domain = A7S_DOMAIN): string | null {
  const sites = listOf(data, 'sites').flatMap((row) => {
    const parsed = siteRow.safeParse(row)
    return parsed.success ? [parsed.data] : []
  })
  const byKey = sites.find((site) => Object.values(site).some((value) => value === siteKey))
  if (byKey) return byKey.id
  const host = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/^www\./, '')
  const byDomain = sites.find((site) => host(site.domain) === domain)
  if (byDomain) return byDomain.id
  return sites.length === 1 ? (sites[0]?.id ?? null) : null
}

export async function a7sSiteId(key: string, fetcher: Fetch = fetch): Promise<string> {
  const id = pickSiteId(dataOf(await a7sGet(key, '/api/sites', [], fetcher)))
  if (!id) throw new A7sReadError(null, 'site_not_found')
  return id
}

// ---- stats ---------------------------------------------------------------------------------

function statsPath(access: A7sAccess, name: string) {
  return `/api/sites/${encodeURIComponent(access.siteId)}/stats/${name}`
}

function rangeParams(period: A7sPeriod, extra: Record<string, string | undefined> = {}, filters: readonly A7sFilter[] = []): Params {
  const params: Params = [['period', period]]
  for (const [name, value] of Object.entries(extra)) if (value !== undefined) params.push([name, value])
  for (const filter of filters) params.push(['filter', filter])
  return params
}

// top: the headline numbers with the period just before. revenueUsd is null when revenue is
// hidden or under a filter that payments do not carry.
export type A7sTotals = {
  visitors: number
  pageviews: number
  aiVisits: number
  aiShare: number | null
  aiReferredVisitors: number | null
  revenueUsd: number | null
}
export type A7sTop = { current: A7sTotals; previous: A7sTotals | null; hasRevenue: boolean }

const totals = z.object({
  visitors: count,
  pageviews: count,
  aiVisits: count.optional().catch(0),
  aiShare: share,
  aiReferredVisitors: maybeCount,
  revenueUsd: z.number().finite().nullable().optional().catch(null),
})
const topData = totals.extend({ previous: totals.nullable().optional().catch(null) })
const topMeta = z.object({ hasRevenue: z.boolean().optional() }).loose().optional().catch(undefined)

const totalsOf = (row: z.infer<typeof totals>): A7sTotals => ({
  visitors: row.visitors,
  pageviews: row.pageviews,
  aiVisits: row.aiVisits ?? 0,
  aiShare: row.aiShare ?? null,
  aiReferredVisitors: row.aiReferredVisitors ?? null,
  revenueUsd: row.revenueUsd ?? null,
})

export function shapeTop(body: unknown): A7sTop {
  const parsed = topData.safeParse(dataOf(body))
  if (!parsed.success) throw new A7sReadError(null)
  const meta = topMeta.parse((body as { meta?: unknown }).meta)
  return {
    current: totalsOf(parsed.data),
    previous: parsed.data.previous ? totalsOf(parsed.data.previous) : null,
    hasRevenue: meta?.hasRevenue ?? true,
  }
}

export async function a7sTop(access: A7sAccess, query: { period: A7sPeriod; filters?: readonly A7sFilter[] }, fetcher: Fetch = fetch): Promise<A7sTop> {
  return shapeTop(await a7sGet(access.key, statsPath(access, 'top'), rangeParams(query.period, {}, query.filters), fetcher))
}

// sessions: people's visit quality, with the period before. Null when the range is outside raw
// event retention. bounceRate is 0..1, visitDuration seconds.
export type A7sSessionTotals = { visits: number | null; viewsPerVisit: number | null; bounceRate: number | null; visitDuration: number | null }
export type A7sSessions = { current: A7sSessionTotals; previous: A7sSessionTotals | null } | null

const sessionTotals = z.object({
  visits: maybeCount,
  viewsPerVisit: maybeCount,
  bounceRate: share,
  visitDuration: maybeCount,
})
const sessionsData = sessionTotals.extend({ previous: sessionTotals.nullable().optional().catch(null) }).nullable()

const sessionTotalsOf = (row: z.infer<typeof sessionTotals>): A7sSessionTotals => ({
  visits: row.visits ?? null,
  viewsPerVisit: row.viewsPerVisit ?? null,
  bounceRate: row.bounceRate ?? null,
  visitDuration: row.visitDuration ?? null,
})

export function shapeSessions(body: unknown): A7sSessions {
  const parsed = sessionsData.safeParse(dataOf(body))
  if (!parsed.success) throw new A7sReadError(null)
  if (!parsed.data) return null
  return { current: sessionTotalsOf(parsed.data), previous: parsed.data.previous ? sessionTotalsOf(parsed.data.previous) : null }
}

export async function a7sSessions(access: A7sAccess, period: A7sPeriod, fetcher: Fetch = fetch): Promise<A7sSessions> {
  return shapeSessions(await a7sGet(access.key, statsPath(access, 'sessions'), rangeParams(period), fetcher))
}

// timeseries: one point per hour (today) or day; `human` counts the chosen metric for people,
// `ai` the AI visits. `t` is the bucket as A7s writes it (a date or a local date-time).
export type A7sMetric = 'visitors' | 'pageviews'
export type A7sPoint = { t: string; human: number; ai: number }

const point = z.object({ t: z.union([z.string(), z.number()]).transform(String), human: count.catch(0), ai: count.optional().catch(0) })

export function shapeTimeseries(body: unknown): A7sPoint[] {
  return listOf(dataOf(body), 'points').map((row) => {
    const parsed = point.safeParse(row)
    if (!parsed.success) throw new A7sReadError(null)
    return { t: parsed.data.t, human: parsed.data.human, ai: parsed.data.ai ?? 0 }
  })
}

export async function a7sTimeseries(access: A7sAccess, query: { period: A7sPeriod; metric: A7sMetric }, fetcher: Fetch = fetch): Promise<A7sPoint[]> {
  return shapeTimeseries(await a7sGet(access.key, statsPath(access, 'timeseries'), rangeParams(query.period, { metric: query.metric }), fetcher))
}

// breakdown: the values of one dimension, largest first. For dim=event, `pageviews` is how many
// times the event was sent.
export type A7sDim =
  | 'source'
  | 'channel'
  | 'campaign'
  | 'page'
  | 'entry_page'
  | 'exit_page'
  | 'country'
  | 'device'
  | 'browser'
  | 'os'
  | 'agent'
  | 'event'
  | 'prop_key'
export type A7sRow = { key: string; visitors: number; pageviews: number; aiVisits: number; revenueUsd: number | null }
export type A7sBreakdownQuery = {
  period: A7sPeriod
  dim: A7sDim
  limit: number
  lens?: A7sLens
  orderBy?: 'visitors' | 'pageviews' | 'aiVisits'
  propKey?: string
  filters?: readonly A7sFilter[]
}

const row = z.object({
  key: z.union([z.string(), z.number()]).nullable().transform((value) => (value === null ? '' : String(value))),
  visitors: count.catch(0),
  pageviews: count.optional().catch(0),
  aiVisits: count.optional().catch(0),
  revenueUsd: z.number().finite().nullable().optional().catch(null),
})

export function shapeBreakdown(body: unknown): A7sRow[] {
  return listOf(dataOf(body), 'rows').flatMap((item) => {
    const parsed = row.safeParse(item)
    if (!parsed.success) return []
    const { key, visitors, pageviews, aiVisits, revenueUsd } = parsed.data
    return [{ key, visitors, pageviews: pageviews ?? 0, aiVisits: aiVisits ?? 0, revenueUsd: revenueUsd ?? null }]
  })
}

export async function a7sBreakdown(access: A7sAccess, query: A7sBreakdownQuery, fetcher: Fetch = fetch): Promise<A7sRow[]> {
  const extra = { dim: query.dim, limit: String(query.limit), lens: query.lens, orderBy: query.orderBy, propKey: query.propKey }
  return shapeBreakdown(await a7sGet(access.key, statsPath(access, 'breakdown'), rangeParams(query.period, extra, query.filters), fetcher))
}

// ai-readers: one row per automated client; class is ai_crawler, ai_fetch, ai_agent or bot.
export type A7sReader = { agent: string; vendor: string | null; kind: string; visits: number; pages: number | null; lastSeen: string | null }

const reader = z.object({
  agent: z.string().min(1),
  vendor: z.string().nullable().optional().catch(null),
  class: z.string().optional().catch('bot'),
  visits: count.catch(0),
  pages: maybeCount,
  lastSeen: z.union([z.string(), z.number()]).nullable().optional().catch(null),
})

export function shapeReaders(body: unknown): A7sReader[] {
  return listOf(dataOf(body), 'rows').flatMap((item) => {
    const parsed = reader.safeParse(item)
    if (!parsed.success) return []
    const data = parsed.data
    return [{ agent: data.agent, vendor: data.vendor ?? null, kind: data.class ?? 'bot', visits: data.visits, pages: data.pages ?? null, lastSeen: data.lastSeen == null ? null : String(data.lastSeen) }]
  })
}

export async function a7sAiReaders(access: A7sAccess, period: A7sPeriod, fetcher: Fetch = fetch): Promise<A7sReader[]> {
  return shapeReaders(await a7sGet(access.key, statsPath(access, 'ai-readers'), rangeParams(period), fetcher))
}
