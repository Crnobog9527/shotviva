import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ value: { CRON_SECRET: 'local-cron-fixture', VERCEL_ENV: 'production' as string | undefined } }))
vi.mock('server-only', () => ({}))
vi.mock('@/core/env', () => ({ serverEnv: () => env.value }))
vi.mock('@/core/site-url', () => ({ appOrigin: 'https://site.test' }))
vi.mock('@/core/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
const shares = vi.hoisted(() => ({ paths: [] as string[], fail: false }))
vi.mock('@/core/auth', () => ({ createAdminSupabase: () => ({}) }))
vi.mock('./share-warm', () => ({
  recentSharePaths: async () => {
    if (shares.fail) throw new Error('db down')
    return shares.paths
  },
}))

import { logger } from '@/core/logger'

import { ASIA_WARM_PATHS, asiaWarmTargets, warmAsiaRoute, warmPages } from './asia-warm'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const req = (token: string) => new Request('https://site.test/api/cron/warm-asia/hkg1', { headers: { authorization: token } })
const page = (cache: string, edge = 'hkg1', status = 200) =>
  new Response('<html></html>', { status, headers: { 'x-vercel-cache': cache, age: '12', 'x-vercel-id': `${edge}::sfo1::abc-1` } })

beforeEach(() => {
  env.value = { CRON_SECRET: 'local-cron-fixture', VERCEL_ENV: 'production' }
  shares.paths = []
  shares.fail = false
  vi.restoreAllMocks()
})

describe('warmPages', () => {
  it('asks for each page once like a signed-out phone browser and reports only its headers', async () => {
    const fetcher = vi.fn(async () => page('PRERENDER'))
    const results = await warmPages('https://site.test', ['/zh', '/pricing'], fetcher)
    expect(fetcher).toHaveBeenCalledTimes(2)
    for (const [url, init] of fetcher.mock.calls as unknown as [string, RequestInit][]) {
      expect(url).toMatch(/^https:\/\/site\.test\/(zh|pricing)$/)
      const headers = new Headers(init.headers)
      expect(headers.get('user-agent')).toMatch(/iPhone/)
      expect(headers.has('cookie')).toBe(false)
      expect(headers.has('authorization')).toBe(false)
      // The RSC headers are the pages' cache key (Vary): a warm request must not send them.
      expect(headers.has('rsc')).toBe(false)
      expect(init.redirect).toBe('manual')
    }
    expect(results).toEqual([
      { path: '/zh', rsc: false, status: 200, cache: 'PRERENDER', age: '12', edge: 'hkg1', ms: expect.any(Number) },
      { path: '/pricing', rsc: false, status: 200, cache: 'PRERENDER', age: '12', edge: 'hkg1', ms: expect.any(Number) },
    ])
  })

})

describe('warmPages: payloads and share links', () => {
  it('asks for a page\'s RSC payload the way a click inside the site does, still without a cookie', async () => {
    const fetcher = vi.fn(async () => page('HIT'))
    const results = await warmPages('https://site.test', [{ path: '/zh/pricing', rsc: true }, { path: '/', rsc: true }], fetcher)
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][]
    expect(calls.map(([url]) => url)).toEqual(['https://site.test/zh/pricing?_rsc=asiawarm', 'https://site.test/?_rsc=asiawarm'])
    for (const [, init] of calls) {
      const headers = new Headers(init.headers)
      expect(headers.get('rsc')).toBe('1')
      expect(headers.has('cookie')).toBe(false)
      expect(headers.has('next-router-prefetch')).toBe(false)
    }
    expect(results.map((result) => [result.path, result.rsc, result.cache])).toEqual([
      ['/zh/pricing', true, 'HIT'],
      ['/', true, 'HIT'],
    ])
  })

  it('never reports a share link\'s id', async () => {
    const fetcher = vi.fn(async () => page('MISS'))
    const results = await warmPages('https://site.test', [{ path: '/zh/s/w/0123456789abcdef0123456789abcdef', secret: true }, { path: '/s/t/abcdef123456', secret: true }], fetcher)
    expect((fetcher.mock.calls as unknown as [string][]).map(([url]) => url)).toEqual([
      'https://site.test/zh/s/w/0123456789abcdef0123456789abcdef',
      'https://site.test/s/t/abcdef123456',
    ])
    expect(results.map((result) => result.path)).toEqual(['/zh/s/w/…', '/s/t/…'])
    expect(JSON.stringify(results)).not.toMatch(/0123456789abcdef|abcdef123456/)
  })

  it('keeps going past a page that fails', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith('/zh')) throw new Error('timeout')
      return page('HIT')
    })
    const results = await warmPages('https://site.test', ['/zh', '/', '/pricing'], fetcher)
    expect(results.map((result) => [result.path, result.status, result.cache])).toEqual([
      ['/zh', null, null],
      ['/', 200, 'HIT'],
      ['/pricing', 200, 'HIT'],
    ])
  })

  it('starts nothing once its time budget is spent, so the route ends inside maxDuration', async () => {
    const fetcher = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
      return page('HIT')
    })
    const paths = ['/a', '/b', '/c', '/d', '/e', '/f', '/g', '/h', '/i']
    const results = await warmPages('https://site.test', paths, fetcher, 10)
    // The first round of four starts inside the budget; nothing after it does.
    expect(fetcher).toHaveBeenCalledTimes(4)
    expect(results.map((result) => result.path)).toEqual(paths)
    expect(results.filter((result) => result.status === null)).toHaveLength(5)
  })

  it('stays inside the routes\' maxDuration in the worst case', () => {
    const read = (file: string, name: string) =>
      Number(readFileSync(ROOT + `src/core/cdn/${file}`, 'utf8').match(new RegExp(`${name} = ([\\d_]+)`))![1].replace(/_/g, ''))
    const timeout = read('warm-request.ts', 'TIMEOUT_MS')
    const budget = read('asia-warm.ts', 'BUDGET_MS')
    const maxDuration = Number(readFileSync(ROOT + 'src/app/api/cron/warm-asia/hkg1/route.ts', 'utf8').match(/maxDuration = (\d+)/)![1])
    expect(budget + timeout).toBeLessThan(maxDuration * 1000)
  })
})

describe('warmAsiaRoute', () => {
  it('refuses missing and wrong credentials without asking for anything', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    for (const token of ['', 'Bearer wrong']) expect((await warmAsiaRoute(req(token), 'hkg1')).status).toBe(401)
    expect(spy).not.toHaveBeenCalled()
  })

  it('does nothing outside production', async () => {
    env.value = { CRON_SECRET: 'local-cron-fixture', VERCEL_ENV: 'preview' }
    const spy = vi.spyOn(globalThis, 'fetch')
    const response = await warmAsiaRoute(req('Bearer local-cron-fixture'), 'hkg1')
    expect(await response.json()).toEqual({ region: 'hkg1', skipped: 'not production' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('warms every page and its payload, then the recent share pages, on the site\'s own origin', async () => {
    shares.paths = ['/s/t/abcdef123456', '/zh/s/t/abcdef123456']
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => page('PRERENDER'))
    const body = await (await warmAsiaRoute(req('Bearer local-cron-fixture'), 'hkg1')).json()
    const total = ASIA_WARM_PATHS.length * 2 + 2
    expect(spy).toHaveBeenCalledTimes(total)
    for (const [url] of spy.mock.calls) expect(String(url).startsWith('https://site.test/')).toBe(true)
    expect(body).toMatchObject({ region: 'hkg1', shares: 2, edges: ['hkg1'], hit: 0, filled: total, failed: 0 })
    expect(JSON.stringify(body)).not.toContain('abcdef123456')
  })

  it('still warms the public pages when the share lists cannot be read', async () => {
    shares.fail = true
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => page('HIT'))
    const body = await (await warmAsiaRoute(req('Bearer local-cron-fixture'), 'hkg1')).json()
    expect(spy).toHaveBeenCalledTimes(ASIA_WARM_PATHS.length * 2)
    expect(body).toMatchObject({ shares: 0, failed: 0 })
    expect(logger.warn).toHaveBeenCalledWith('cdn.asia_warm_shares_failed', expect.anything())
  })
})

describe('the warm list and its wiring', () => {
  it('covers every page the US warm (scripts/html-budget.json) covers', () => {
    const budget = JSON.parse(readFileSync(ROOT + 'scripts/html-budget.json', 'utf8')) as { profiles: Record<string, Record<string, unknown>> }
    const tracked = new Set(Object.values(budget.profiles).flatMap((profile) => Object.keys(profile)))
    for (const path of tracked) expect(ASIA_WARM_PATHS).toContain(path)
  })

  it('lists only public pages (no API, app or admin address)', () => {
    // /partners/join is the one public partner page; /partners and everything else under it is
    // the signed-in partner area.
    const listed = ASIA_WARM_PATHS.filter((path) => !/^\/(zh\/)?partners\/join$/.test(path))
    for (const path of listed) expect(path).not.toMatch(/^\/(zh\/)?(api|admin|account|generate|photos|checkout|partners|wishlist)\b/)
  })

  it('puts documents first, payloads next and share pages last, so the time budget cuts the least useful', () => {
    const targets = asiaWarmTargets(['/s/w/x'])
    const n = ASIA_WARM_PATHS.length
    expect(targets.slice(0, n).every((target) => !target.rsc && !target.secret)).toBe(true)
    expect(targets.slice(n, 2 * n).every((target) => target.rsc)).toBe(true)
    expect(targets.slice(2 * n)).toEqual([{ path: '/s/w/x', secret: true }])
    expect(ASIA_WARM_PATHS).toContain('/zh/partners/join')
  })

  it('runs each route in its own Asian region on a cron', () => {
    const vercel = JSON.parse(readFileSync(ROOT + 'vercel.json', 'utf8')) as {
      crons: { path: string; schedule: string }[]
      functions: Record<string, { regions: string[] }>
    }
    for (const region of ['hkg1', 'sin1']) {
      expect(vercel.functions[`src/app/api/cron/warm-asia/${region}/route.ts`]).toEqual({ regions: [region] })
      expect(vercel.crons).toContainEqual({ path: `/api/cron/warm-asia/${region}`, schedule: '*/10 * * * *' })
      expect(readFileSync(ROOT + `src/app/api/cron/warm-asia/${region}/route.ts`, 'utf8')).toContain(`warmAsiaRoute(request, '${region}')`)
    }
  })
})
