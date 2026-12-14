import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/analytics', useSearchParams: () => null }))

const { A7sHeadline, A7sTrend, bucketLabel } = await import('./a7s-parts')
const { A7sAiBlock, A7sBreakdown, A7sEventsBlock, rowLabel } = await import('./a7s-tables')
const { A7sFunnelsPanel } = await import('./a7s-funnels')
const { parseTrafficTabs, trafficHref } = await import('./a7s-traffic')

const text = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const row = (key: string, visitors: number, pageviews = visitors, aiVisits = 0) => ({ key, visitors, pageviews, aiVisits, revenueUsd: null })
const query = { view: 'traffic' as const, range: '7d' as const, dim: 'none' as const, sort: 'views' as const }

describe('A7s traffic blocks', () => {
  it('headline: visit quality row and the no-revenue note', () => {
    const top = { status: 'ok' as const, data: { current: { visitors: 10, pageviews: 20, aiVisits: 5, aiShare: 0.2, aiReferredVisitors: 1, revenueUsd: null }, previous: null, hasRevenue: false } }
    const sessions = { status: 'ok' as const, data: { current: { visits: 12, viewsPerVisit: 1.66, bounceRate: 0.5, visitDuration: 95 }, previous: null } }
    const html = text(createElement(A7sHeadline, { range: '7d', top, sessions }))
    expect(html).toMatch(/每次访问浏览 .* 1\.7/)
    expect(html).toMatch(/跳出率 .* 50%/)
    expect(html).toContain('1 分 35 秒')
    expect(html).toContain('A7s 还没收到过付款')
  })

  it('says why instead of zero: not connected, failed, daily totals only', () => {
    expect(text(createElement(A7sHeadline, { range: '7d', top: { status: 'unconfigured' } }))).toContain('A7s 未连接')
    expect(text(createElement(A7sEventsBlock, { state: { status: 'failed', code: null } }))).toContain('A7s 暂时读不到')
    const daily = text(createElement(A7sBreakdown, { title: '从哪里来', desc: '', dim: 'campaign', tabs: [], state: { status: 'failed', code: 'dimension_unavailable' } }))
    expect(daily).toContain('只有每日汇总')
  })

  it('breakdown rows get readable names', () => {
    const html = text(createElement(A7sBreakdown, { title: '从哪里来', desc: '', dim: 'channel', tabs: [], state: { status: 'ok', data: [row('search', 40, 90), row('ai', 3)] } }))
    expect(html).toMatch(/搜索引擎 40 90/)
    expect(rowLabel('source', '')).toBe('直接访问 / 没有来路')
    expect(rowLabel('country', 'US')).toContain('（US）')
    expect(rowLabel('device', 'mobile')).toBe('手机')
  })

  it('trend bars carry their numbers; hours and days read short', () => {
    const html = renderToStaticMarkup(createElement(A7sTrend, { range: 'today', metric: 'visitors', tabs: [], state: { status: 'ok', data: [{ t: '2026-12-14T10:00:00+08:00', human: 4, ai: 2 }] } }))
    expect(html).toContain('10:00：访客 4，AI 访问 2')
    expect(bucketLabel('2026-12-14')).toBe('12-14')
  })

  it('AI readers and the pages AI reads; events without page views', () => {
    const readers = { status: 'ok' as const, data: [{ agent: 'GPTBot', vendor: 'OpenAI', kind: 'ai_crawler', visits: 120, pages: 44, lastSeen: '2026-12-14T09:12:00' }] }
    const ai = text(createElement(A7sAiBlock, { readers, pages: { status: 'ok', data: [row('/pricing', 0, 0, 33)] } }))
    expect(ai).toMatch(/GPTBot OpenAI AI 爬虫 120 44 2026-12-14 09:12/)
    expect(ai).toMatch(/\/pricing 33/)
    const events = text(createElement(A7sEventsBlock, { state: { status: 'ok', data: [row('pageview', 900), row('signup', 12, 13)] } }))
    expect(events).toMatch(/注册 signup 12 13/)
    expect(events).not.toContain('pageview')
  })

  it('funnels say they are event counts and show each step', () => {
    const state = { status: 'ok' as const, data: [{ key: 'pricing' as const, steps: [{ key: 'pricing', visitors: 200, ofPrevious: null, summed: false }, { key: 'checkout_start', visitors: 10, ofPrevious: 0.05, summed: false }] }] }
    const html = text(createElement(A7sFunnelsPanel, { range: '7d', state }))
    expect(html).toContain('不是同一批人按顺序走下来的转化')
    expect(html).toMatch(/看过定价页 .* 200/)
    expect(html).toContain('上一步的 5%')
  })

  it('tabs live in the URL, defaults left out', () => {
    const tabs = parseTrafficTabs({ src: 'channel', pg: 'bogus', metric: 'pageviews' })
    expect(tabs).toEqual({ metric: 'pageviews', src: 'channel', pg: 'page', geo: 'country' })
    expect(trafficHref(query, tabs, { geo: 'os' })).toBe('/admin/analytics?view=traffic&metric=pageviews&src=channel&geo=os')
  })
})
