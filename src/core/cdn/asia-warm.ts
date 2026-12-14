import 'server-only'

import { createAdminSupabase } from '@/core/auth'
import { authorizedCron } from '@/core/cron/authorized'
import { serverEnv } from '@/core/env'
import { logger } from '@/core/logger'
import { appOrigin } from '@/core/site-url'

import { recentSharePaths } from './share-warm'
import { warmOne, type Fetch, type WarmResult, type WarmTarget } from './warm-request'

export type { WarmResult, WarmTarget } from './warm-request'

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
//
// Each public page is asked for twice: once as a document (a first visit) and once as its RSC
// payload (`RSC: 1`, what a click on a link inside the site fetches). The edge caches the two
// apart, and the payload used to be left cold: 25 minutes after a deploy every public page's
// payload still answered PRERENDER from hkg1 (TTFB 0.60-0.74 s from Hong Kong against 0.15-0.2 s on
// a HIT, 2026-12-10), so nearly every mainland click paid a trip to the origin. Vercel keys the
// payload on the path alone (the `_rsc` value and the router-state header a browser sends do not
// split it, checked on production), so one request per page fills it for every visitor.
//
// Share pages (/s/t, /s/w) made in the last week are asked for too, as documents (they are
// opened from a link, never by a click inside the site): see share-warm.ts.

// The pages scripts/html-budget.json tracks (the warm-production.yml list), plus the public
// pages mainland visitors land on that it does not cover (analytics entry pages, 30 days to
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
  // The partner programme's public join page (/zh/partners: 11 mainland views in 30 days to
  // 2026-12-10). Not /partners itself: that is the signed-in partner dashboard, which sends a
  // signed-out visitor here, so warming it would only fill an empty frame.
  '/zh/partners/join',
  '/partners/join',
] as const

const CONCURRENCY = 4
// Within the routes' maxDuration (60 s) even when every request hangs: each request gives up after
// TIMEOUT_MS (warm-request.ts), and none starts once 45 s have passed (the rest are reported as
// skipped, status null).
const BUDGET_MS = 45_000

const asTarget = (entry: string | WarmTarget): WarmTarget => (typeof entry === 'string' ? { path: entry } : entry)
// A share link's id never leaves this module: /zh/s/w/<id> is reported as /zh/s/w/…
const reportedPath = (target: WarmTarget) => (target.secret ? target.path.replace(/\/s\/([tw])\/[^/?]+/, '/s/$1/…') : target.path)

export async function warmPages(origin: string, entries: readonly (string | WarmTarget)[], fetcher: Fetch = fetch, budgetMs = BUDGET_MS): Promise<WarmResult[]> {
  const targets = entries.map(asTarget)
  const results: (WarmResult | undefined)[] = new Array(targets.length)
  let next = 0
  const deadline = performance.now() + budgetMs
  async function worker() {
    for (let index = next++; index < targets.length; index = next++) {
      const target = targets[index]
      const head = { path: reportedPath(target), rsc: Boolean(target.rsc) }
      results[index] =
        performance.now() > deadline
          ? { ...head, status: null, cache: null, age: null, edge: null, ms: 0 }
          : { ...head, ...(await warmOne(origin, target, fetcher)) }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker))
  return results as WarmResult[]
}

// What the cron asks for, in order of value: every public page as a document, then as a
// payload, then the recent share pages (the budget cuts from the end).
export function asiaWarmTargets(sharePaths: readonly string[]): WarmTarget[] {
  return [
    ...ASIA_WARM_PATHS.map((path) => ({ path })),
    ...ASIA_WARM_PATHS.map((path) => ({ path, rsc: true })),
    ...sharePaths.map((path) => ({ path, secret: true })),
  ]
}

// The cron route of one region (app/api/cron/warm-asia/<region>/route.ts).
export async function warmAsiaRoute(request: Request, region: string): Promise<Response> {
  if (!authorizedCron(request)) return new Response(null, { status: 401 })
  // Production only: a preview has no crons, and its pages are not what mainland visitors open.
  if (serverEnv().VERCEL_ENV !== 'production') return Response.json({ region, skipped: 'not production' })
  // A failed read of the share lists still warms the public pages.
  const sharePaths = await recentSharePaths(createAdminSupabase()).catch((error: unknown) => {
    logger.warn('cdn.asia_warm_shares_failed', { error })
    return []
  })
  const results = await warmPages(appOrigin, asiaWarmTargets(sharePaths))
  const summary = {
    region,
    shares: sharePaths.length,
    edges: [...new Set(results.map((result) => result.edge ?? '-'))],
    hit: results.filter((result) => result.cache === 'HIT').length,
    filled: results.filter((result) => result.cache !== null && result.cache !== 'HIT').length,
    failed: results.filter((result) => result.status !== 200).length,
  }
  logger.info('cdn.asia_warm', summary)
  return Response.json({ ...summary, results })
}
