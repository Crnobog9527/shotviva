import 'server-only'

import { authorizedCron } from '@/core/cron/authorized'
import { serverEnv } from '@/core/env'
import { logger } from '@/core/logger'
import { appOrigin } from '@/core/site-url'

// Warming Vercel's Asian edge caches from inside Asia (Owner 2026-11-29).
//
// Every production deploy starts each edge location with an empty page cache: the first mainland
// visitor of a page waits for Vercel to fetch it (x-vercel-cache: PRERENDER, TTFB 1.1-2.6 s from
// Chengdu against 0.28 s on a HIT). warm-production.yml warms after each deploy, but from GitHub's
// US runners, so it fills the US edge. Mainland visitors arrive at hkg1 or sin1 (both seen from
// one Chengdu line on consecutive days). A function pinned to one of those regions (vercel.json
// `functions` → `regions`) that asks for the site's public pages reaches the edge of its own
// region, so the next mainland visitor finds the page there. Vercel's cron calls it every 10
// minutes (Bearer CRON_SECRET): once a deploy is warm, the repeat requests are cheap edge HITs that
// also keep rarely visited pages from being evicted.
//
// Only public, prerendered pages, asked for like a signed-out phone browser: no cookie is sent,
// nothing a signed-in visitor sees is touched, and the cache key is the one a visitor's request
// uses (Vercel varies these pages on the RSC headers only, never sent here). The answer reports
// statuses and cache headers, never a page's body.

// The pages scripts/html-budget.json tracks (the warm-production.yml list), plus the public
// pages mainland visitors land on that it does not cover (PVUV entry pages, 30 days to
// 2026-11-29). Template pages (/t/…) had no mainland entries, so they wait until they do.
export const ASIA_WARM_PATHS = [
  '/zh',
  '/',
  '/zh/pricing',
  '/pricing',
  '/zh/ai-restaurant-menu',
  '/ai-restaurant-menu',
  '/zh/commercial-photography',
  '/commercial-photography',
  '/zh/image-to-image-generator',
  '/image-to-image-generator',
  '/transparent-background',
  '/hospitality-photography',
  '/zh/hospitality-photography',
  '/zh/template-requests',
  '/template-requests',
  '/zh/login',
  '/zh/signup',
  '/login',
  '/signup',
] as const

// A phone browser, the kind of visitor this is for (the pages do not vary on the user agent).
const USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const CONCURRENCY = 4
// Within the routes' maxDuration (60 s) even when every request hangs: each request gives up after
// 8 s, and none starts once 45 s have passed (the rest are reported as skipped, status null).
const TIMEOUT_MS = 8_000
const BUDGET_MS = 45_000

export type WarmResult = {
  path: string
  status: number | null
  cache: string | null
  age: string | null
  // The edge location that answered: the first part of x-vercel-id (e.g. "hkg1").
  edge: string | null
  ms: number
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>

export async function warmPages(origin: string, paths: readonly string[], fetcher: Fetch = fetch, budgetMs = BUDGET_MS): Promise<WarmResult[]> {
  const results: WarmResult[] = []
  const queue = [...paths]
  const deadline = performance.now() + budgetMs
  async function worker() {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      const started = performance.now()
      if (started > deadline) {
        results.push({ path, status: null, cache: null, age: null, edge: null, ms: 0 })
        continue
      }
      try {
        const response = await fetcher(origin + path, {
          headers: { 'user-agent': USER_AGENT, accept: 'text/html', 'accept-encoding': 'br, gzip', 'accept-language': path.startsWith('/zh') ? 'zh-CN,zh;q=0.9' : 'en-US,en;q=0.9' },
          redirect: 'manual',
          cache: 'no-store',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        const ms = Math.round(performance.now() - started)
        // The body is the page itself: read and dropped, so the edge completes the transfer.
        await response.arrayBuffer().catch(() => undefined)
        results.push({
          path,
          status: response.status,
          cache: response.headers.get('x-vercel-cache'),
          age: response.headers.get('age'),
          edge: response.headers.get('x-vercel-id')?.split('::')[0] ?? null,
          ms,
        })
      } catch {
        results.push({ path, status: null, cache: null, age: null, edge: null, ms: Math.round(performance.now() - started) })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, paths.length) }, worker))
  return results.sort((a, b) => paths.indexOf(a.path) - paths.indexOf(b.path))
}

// The cron route of one region (app/api/cron/warm-asia/<region>/route.ts).
export async function warmAsiaRoute(request: Request, region: string): Promise<Response> {
  if (!authorizedCron(request)) return new Response(null, { status: 401 })
  // Production only: a preview has no crons, and its pages are not what mainland visitors open.
  if (serverEnv().VERCEL_ENV !== 'production') return Response.json({ region, skipped: 'not production' })
  const results = await warmPages(appOrigin, ASIA_WARM_PATHS)
  const summary = {
    region,
    edges: [...new Set(results.map((result) => result.edge ?? '-'))],
    hit: results.filter((result) => result.cache === 'HIT').length,
    filled: results.filter((result) => result.cache !== null && result.cache !== 'HIT').length,
    failed: results.filter((result) => result.status !== 200).length,
  }
  logger.info('cdn.asia_warm', summary)
  return Response.json({ ...summary, results })
}
