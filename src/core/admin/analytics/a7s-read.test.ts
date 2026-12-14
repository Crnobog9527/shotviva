import { describe, expect, it, vi } from 'vitest'

import { a7sAiReaders, a7sBreakdown, a7sGet, a7sSessions, a7sSiteId, a7sTimeseries, a7sTop, A7sReadError, pickSiteId } from './a7s-read'

const KEY = 'a7s_test_key'
const access = { key: KEY, siteId: 'st_4f9k2m' }

function fake(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
}
const urlOf = (mock: ReturnType<typeof fake>) => new URL(String(mock.mock.calls[0]?.[0]))

describe('a7sGet', () => {
  it('sends the key only as a bearer token and keeps repeated parameters', async () => {
    const fetcher = fake(200, { data: [] })
    await a7sGet(KEY, '/api/sites/st_1/stats/breakdown', [['period', '7d'], ['filter', 'page:is:/'], ['filter', 'page:is:/zh']], fetcher)
    const url = urlOf(fetcher)
    expect(url.origin + url.pathname).toBe('https://a7s.ai/api/sites/st_1/stats/breakdown')
    expect(url.searchParams.getAll('filter')).toEqual(['page:is:/', 'page:is:/zh'])
    expect(url.toString()).not.toContain(KEY)
    expect((fetcher.mock.calls[0]?.[1]?.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`)
  })

  it('turns refusals, network errors and non-JSON into A7sReadError with the stable code, never the key', async () => {
    const refused = a7sGet(KEY, '/api/sites', [], fake(400, { error: { code: 'dimension_unavailable', message: 'no' } }))
    await expect(refused).rejects.toMatchObject({ status: 400, code: 'dimension_unavailable' })
    await expect(a7sGet(KEY, '/api/sites', [], vi.fn(async () => Promise.reject(new Error(`boom ${KEY}`))))).rejects.toBeInstanceOf(A7sReadError)
    const notJson = vi.fn(async () => new Response('<html>', { status: 200 }))
    const error = await a7sGet(KEY, '/api/sites', [], notJson).catch((e: Error) => e)
    expect(error).toBeInstanceOf(A7sReadError)
    expect(String((error as Error).message)).not.toContain(KEY)
  })
})

describe('site id', () => {
  const sites = [
    { id: 'st_other', domain: 'example.com', publicKey: 's_other' },
    { id: 'st_ours', domain: 'www.shotviva.com', publicKey: 's_x3zvveai' },
  ]
  it('finds the site by its public key, then by domain, then the only site', () => {
    expect(pickSiteId(sites)).toBe('st_ours')
    expect(pickSiteId([{ id: 'st_a', domain: 'example.com' }, { id: 'st_b', domain: 'shotviva.com' }])).toBe('st_b')
    expect(pickSiteId([{ id: 'st_only', domain: 'elsewhere.dev' }])).toBe('st_only')
    expect(pickSiteId([{ id: 'st_a', domain: 'a.com' }, { id: 'st_b', domain: 'b.com' }])).toBeNull()
  })
  it('reads /api/sites and fails when no site fits', async () => {
    await expect(a7sSiteId(KEY, fake(200, { data: sites }))).resolves.toBe('st_ours')
    await expect(a7sSiteId(KEY, fake(200, { data: [] }))).rejects.toMatchObject({ code: 'site_not_found' })
  })
})

describe('stats', () => {
  it('top: current, previous and whether revenue exists', async () => {
    const fetcher = fake(200, {
      data: { visitors: 25445, pageviews: 36579, aiVisits: 18127, aiShare: 0.3314, aiReferredVisitors: 10023, revenueUsd: 4779, previous: { visitors: 25578, pageviews: 37067, aiVisits: 18706, aiShare: 0.3354, aiReferredVisitors: 10172, revenueUsd: 5844 } },
      meta: { hasRevenue: true },
    })
    const top = await a7sTop(access, { period: '7d', filters: ['page:is:/'] }, fetcher)
    expect(top.current).toEqual({ visitors: 25445, pageviews: 36579, aiVisits: 18127, aiShare: 0.3314, aiReferredVisitors: 10023, revenueUsd: 4779 })
    expect(top.previous?.visitors).toBe(25578)
    expect(top.hasRevenue).toBe(true)
    const url = urlOf(fetcher)
    expect(url.pathname).toBe('/api/sites/st_4f9k2m/stats/top')
    expect([url.searchParams.get('period'), url.searchParams.get('filter')]).toEqual(['7d', 'page:is:/'])
  })

  it('top: hidden revenue reads as null, a malformed answer throws', async () => {
    const top = await a7sTop(access, { period: 'today' }, fake(200, { data: { visitors: 1, pageviews: 2, aiVisits: 0, aiShare: 0, aiReferredVisitors: 0, revenueUsd: null }, meta: { hasRevenue: false } }))
    expect(top).toMatchObject({ previous: null, hasRevenue: false, current: { revenueUsd: null } })
    await expect(a7sTop(access, { period: 'today' }, fake(200, { data: { visitors: 'x' } }))).rejects.toBeInstanceOf(A7sReadError)
  })

  it('sessions: the quality numbers with the previous period, null outside retention', async () => {
    const body = { data: { visits: 900, viewsPerVisit: 2.4, bounceRate: 0.41, visitDuration: 95, totalEvents: 12, previous: { visits: 800, viewsPerVisit: 2.1, bounceRate: 0.45, visitDuration: 80 } } }
    const sessions = await a7sSessions(access, '30d', fake(200, body))
    expect(sessions?.current).toEqual({ visits: 900, viewsPerVisit: 2.4, bounceRate: 0.41, visitDuration: 95 })
    expect(sessions?.previous?.bounceRate).toBe(0.45)
    await expect(a7sSessions(access, '30d', fake(200, { data: null }))).resolves.toBeNull()
  })

  it('timeseries: one point per bucket, people and AI', async () => {
    const fetcher = fake(200, { data: [{ t: '2026-12-13', human: 10, ai: 4 }, { t: '2026-12-14', human: 12, ai: 0 }] })
    expect(await a7sTimeseries(access, { period: '7d', metric: 'pageviews' }, fetcher)).toEqual([{ t: '2026-12-13', human: 10, ai: 4 }, { t: '2026-12-14', human: 12, ai: 0 }])
    expect(urlOf(fetcher).searchParams.get('metric')).toBe('pageviews')
  })

  it('breakdown: rows with every count, query passed through, odd rows dropped', async () => {
    const fetcher = fake(200, { data: [{ key: '/pricing', visitors: 80, pageviews: 140, aiVisits: 9, revenueUsd: 30 }, { key: null, visitors: 3 }, { nope: true }] })
    const rows = await a7sBreakdown(access, { period: '30d', dim: 'prop_key', limit: 10, lens: 'human', orderBy: 'visitors', propKey: 'collection_id', filters: ['event:is:signup'] }, fetcher)
    expect(rows).toEqual([
      { key: '/pricing', visitors: 80, pageviews: 140, aiVisits: 9, revenueUsd: 30 },
      { key: '', visitors: 3, pageviews: 0, aiVisits: 0, revenueUsd: null },
    ])
    const params = urlOf(fetcher).searchParams
    expect(Object.fromEntries(params)).toMatchObject({ period: '30d', dim: 'prop_key', limit: '10', lens: 'human', orderBy: 'visitors', propKey: 'collection_id', filter: 'event:is:signup' })
  })

  it('ai-readers: agent, vendor, class, visits, pages, last seen', async () => {
    const rows = await a7sAiReaders(access, '7d', fake(200, { data: [{ agent: 'GPTBot', vendor: 'OpenAI', class: 'ai_crawler', visits: 120, pages: 44, lastSeen: '2026-12-14T09:12:00+08:00' }] }))
    expect(rows).toEqual([{ agent: 'GPTBot', vendor: 'OpenAI', kind: 'ai_crawler', visits: 120, pages: 44, lastSeen: '2026-12-14T09:12:00+08:00' }])
  })
})
