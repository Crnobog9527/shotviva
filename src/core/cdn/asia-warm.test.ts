import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ value: { CRON_SECRET: 'local-cron-fixture', VERCEL_ENV: 'production' as string | undefined } }))
vi.mock('server-only', () => ({}))
vi.mock('@/core/env', () => ({ serverEnv: () => env.value }))
vi.mock('@/core/site-url', () => ({ appOrigin: 'https://site.test' }))
vi.mock('@/core/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { ASIA_WARM_PATHS, warmAsiaRoute, warmPages } from './asia-warm'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const req = (token: string) => new Request('https://site.test/api/cron/warm-asia/hkg1', { headers: { authorization: token } })
const page = (cache: string, edge = 'hkg1', status = 200) =>
  new Response('<html></html>', { status, headers: { 'x-vercel-cache': cache, age: '12', 'x-vercel-id': `${edge}::sfo1::abc-1` } })

beforeEach(() => {
  env.value = { CRON_SECRET: 'local-cron-fixture', VERCEL_ENV: 'production' }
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
      { path: '/zh', status: 200, cache: 'PRERENDER', age: '12', edge: 'hkg1', ms: expect.any(Number) },
      { path: '/pricing', status: 200, cache: 'PRERENDER', age: '12', edge: 'hkg1', ms: expect.any(Number) },
    ])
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
    const source = readFileSync(ROOT + 'src/core/cdn/asia-warm.ts', 'utf8')
    const timeout = Number(source.match(/TIMEOUT_MS = ([\d_]+)/)![1].replace(/_/g, ''))
    const budget = Number(source.match(/BUDGET_MS = ([\d_]+)/)![1].replace(/_/g, ''))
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

  it('warms every page on the site\'s own origin and says which edge answered', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => page('PRERENDER'))
    const body = await (await warmAsiaRoute(req('Bearer local-cron-fixture'), 'hkg1')).json()
    expect(spy).toHaveBeenCalledTimes(ASIA_WARM_PATHS.length)
    for (const [url] of spy.mock.calls) expect(String(url).startsWith('https://site.test/')).toBe(true)
    expect(body).toMatchObject({ region: 'hkg1', edges: ['hkg1'], hit: 0, filled: ASIA_WARM_PATHS.length, failed: 0 })
  })
})

describe('the warm list and its wiring', () => {
  it('covers every page the US warm (scripts/html-budget.json) covers', () => {
    const budget = JSON.parse(readFileSync(ROOT + 'scripts/html-budget.json', 'utf8')) as { profiles: Record<string, Record<string, unknown>> }
    const tracked = new Set(Object.values(budget.profiles).flatMap((profile) => Object.keys(profile)))
    for (const path of tracked) expect(ASIA_WARM_PATHS).toContain(path)
  })

  it('lists only public pages (no API, app or admin address)', () => {
    for (const path of ASIA_WARM_PATHS) expect(path).not.toMatch(/^\/(zh\/)?(api|admin|account|generate|photos|checkout|partners|wishlist)\b/)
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
