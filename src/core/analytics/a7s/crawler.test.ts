import { describe, expect, it, vi } from 'vitest'

import { A7S_COLLECT_URL } from './collect'
import { crawlerHitOf, reportA7sCrawler } from './crawler'

function request(path: string, headers: Record<string, string>) {
  const url = new URL(`https://shotviva.com${path}`)
  return { headers: new Headers(headers), nextUrl: { origin: url.origin, pathname: url.pathname } } as never
}

const GPT = 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)'
const CHROME = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131 Safari/537.36'

describe('crawlerHitOf', () => {
  it('reports an automated client fetching a page, with origin and path only', () => {
    const hit = crawlerHitOf(request('/pricing', { 'user-agent': GPT, 'x-forwarded-for': '20.171.207.1, 10.0.0.1', referer: 'https://chat.openai.com/c/secret?q=1' }), 1_796_720_000_000)
    expect(hit).toEqual({ t: 1_796_720_000, u: 'https://shotviva.com/pricing', ua: GPT, ip: '20.171.207.1', r: 'https://chat.openai.com', st: 0 })
  })

  it('masks the id of share and result pages', () => {
    expect(crawlerHitOf(request('/zh/s/t/abcd1234', { 'user-agent': GPT, 'x-forwarded-for': '1.1.1.1' }))?.u).toBe('https://shotviva.com/zh/s/t/:id')
    expect(crawlerHitOf(request('/g/job-1', { 'user-agent': GPT, 'x-forwarded-for': '1.1.1.1' }))?.u).toBe('https://shotviva.com/g/:id')
  })

  it('cuts private pages to their section, so an org invite token never leaves', () => {
    const ua = { 'user-agent': 'Slackbot-LinkExpanding 1.0', 'x-forwarded-for': '1.1.1.1' }
    expect(crawlerHitOf(request('/zh/join/org/secret-token', ua))?.u).toBe('https://shotviva.com/zh/join')
    expect(crawlerHitOf(request('/join/org/secret-token', ua))?.u).toBe('https://shotviva.com/join')
    expect(crawlerHitOf(request('/generate/abc', ua))?.u).toBe('https://shotviva.com/generate')
    expect(crawlerHitOf(request('/joined', ua))?.u).toBe('https://shotviva.com/joined')
  })

  it('skips people, assets, the API and unknown addresses; keeps robots.txt, sitemaps and llms.txt', () => {
    const ip = { 'x-forwarded-for': '1.1.1.1' }
    expect(crawlerHitOf(request('/', { 'user-agent': CHROME, ...ip }))).toBeNull()
    expect(crawlerHitOf(request('/a.png', { 'user-agent': GPT, ...ip }))).toBeNull()
    expect(crawlerHitOf(request('/api/version', { 'user-agent': GPT, ...ip }))).toBeNull()
    expect(crawlerHitOf(request('/', { 'user-agent': GPT }))).toBeNull()
    for (const path of ['/robots.txt', '/sitemap.xml', '/llms.txt']) expect(crawlerHitOf(request(path, { 'user-agent': GPT, ...ip }))).not.toBeNull()
  })
})

describe('reportA7sCrawler', () => {
  it('sends after the response with the secret key, and nothing without one', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 202 }))
    const waits: Promise<unknown>[] = []
    const event = { waitUntil: (p: Promise<unknown>) => void waits.push(p) }
    const req = request('/', { 'user-agent': GPT, 'x-forwarded-for': '1.1.1.1' })
    reportA7sCrawler(req, event, () => undefined, fetch)
    expect(waits).toHaveLength(0)
    reportA7sCrawler(req, event, () => 'a7s_sk_test', fetch)
    await Promise.all(waits)
    expect(fetch).toHaveBeenCalledWith(A7S_COLLECT_URL, expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ authorization: 'Bearer a7s_sk_test' }) }))
  })

  it('never throws, also when the send fails', async () => {
    const waits: Promise<unknown>[] = []
    const event = { waitUntil: (p: Promise<unknown>) => void waits.push(p) }
    expect(() => reportA7sCrawler(request('/', { 'user-agent': GPT, 'x-forwarded-for': '1.1.1.1' }), event, () => 'k', () => Promise.reject(new Error('down')))).not.toThrow()
    await expect(Promise.all(waits)).resolves.toBeDefined()
    expect(() => reportA7sCrawler(request('/', { 'user-agent': GPT }), undefined, () => 'k')).not.toThrow()
  })
})
