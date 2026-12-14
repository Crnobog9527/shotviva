import createMiddleware from 'next-intl/middleware'
import type { NextFetchEvent, NextRequest, NextResponse } from 'next/server'

import { isAffiliateEnabled, requiresAffiliateProgram } from '@/core/affiliate/feature'
import { notFoundResponse } from '@/core/auth/proxy-gates'
import { captureHandoffLink } from '@/core/auth/handoff/proxy-link'
import { recordReferral } from '@/core/affiliate/referral'
import { analyticsCookiesAllowed, withAnalyticsRegion } from '@/core/analytics/consent'
import { reportA7sCrawler } from '@/core/analytics/a7s/crawler'
import { withFirstTouch } from '@/core/attribution/proxy'
import { proxyGate, type Forward } from '@/core/auth/proxy'
import { captureCodeLink } from '@/core/codes/link'
import { isBadGalleryPage } from '@/core/gallery/page-number'
import { isBlogPattern } from '@/core/blog/translated-paths'
import { galleryWorkIdOf, liveGalleryGate } from '@/core/gallery/proxy-gate'
import { serverEnv } from '@/core/env'
import { shellProxyAnswer } from '@/core/offline/shell-proxy'
import { publicEnv } from '@/core/public-env'
import { experimentRoute, isBotRequest, OPTION_PAGES, toOptionPage, withExperimentCookie, type RouteOutcome } from '@/core/experiments/server'
import { viaImageCdn } from '@/core/storage/image-cdn-guard'
import { routing } from '@/core/i18n/routing'
import { canonicalRedirectResponse, isRoutePlaceholderPath, withHostNoindex } from '@/core/seo'
import { experimentRegistry } from '@/site/experiments/registry'
import { site } from '@/site/site.config'

const hosts = { canonicalHost: site.brand.domain, redirectHosts: site.indexing.canonicalRedirectHosts }
// One per proxy instance: it holds the gallery switch for a few seconds (core/gallery/proxy-gate.ts).
const isShownWork = liveGalleryGate(site)

// next-intl's router: /pricing is served from app/[locale] as `en`, /zh/pricing as `zh`, and
// /en/pricing redirects to /pricing. It never redirects by browser language (ARCHITECTURE §17).
const localeRouter = createMiddleware(routing)

// Production's vercel.app host 308s to the real domain once it is configured (ARCHITECTURE
// §12.0). Then the Supabase session is refreshed and /admin (404), signed-in pages (307 to the
// login page of the same language) and /zh addresses of English-only pages (the Chinese 404)
// answer with real statuses before rendering; pages still call requireUser()/requireAdmin().
// Every response gets X-Robots-Tag while indexing is closed or off-domain, and the analytics
// region cookie (T70).
// Pages and APIs never answer through the image CDN (core/storage/image-cdn-guard.ts); then the
// canonical-host redirect.
// Then Create's app shell and its navigation preload (ARCHITECTURE §18.3), before any session work
// or cookie (core/offline/shell-proxy.ts). Then the WeChat sign-in hand-off link (?handoff=), straight
// to the same page with the reference in the fragment, before any session work, cookie or referral
// (core/auth/handoff/proxy-link.ts).
function earlyResponse(request: NextRequest) {
  if (viaImageCdn(request.headers)) return notFoundResponse()
  const redirect = canonicalRedirectResponse(request, hosts)
  if (redirect) return redirect
  const answer = shellProxyAnswer(request, publicEnv.NEXT_PUBLIC_APP_VERSION) ?? captureHandoffLink(request)
  return answer ? withHostNoindex(answer, request, hosts.canonicalHost) : null
}

// /gallery?page= outside 1–20 (T108): a real 404 here, since the page reads the number inside a
// Suspense boundary, after its status is sent. The experiments' prerendered option pages
// (ARCHITECTURE §16.5) are reached only through the rewrite in experimentForward. An address with a
// route placeholder such as /join/org/[token] would render the route's fallback shell and throw
// (core/seo/route-placeholder.ts).
function closedAddress(request: NextRequest): boolean {
  const { pathname } = request.nextUrl
  return isBadGalleryPage(request.nextUrl) || OPTION_PAGES.test(pathname) || isRoutePlaceholderPath(pathname)
}

// The locale router, handed the A/B option's page instead of the address when there is one.
function experimentForward(experiment: RouteOutcome | null): Forward {
  const rewrite = experiment?.rewrite
  return rewrite ? (forwarded) => toOptionPage(localeRouter, forwarded, rewrite) : localeRouter
}

// The cookies every page answer may carry. Whether analytics may use cookies for this visitor
// (ARCHITECTURE §16.1, T70; the test site and local dev accept ?sv_country=XX to act as a visitor
// from that country); the A/B assignment (§16.5); the first-touch landing (§16.6), kept only where
// analytics may keep something, and sealed with a server-only key (none, none set).
function visitorCookies(response: NextResponse, request: NextRequest, experiment: RouteOutcome | null) {
  const env = serverEnv()
  const options = { testOverride: env.VERCEL_ENV !== 'production' }
  withAnalyticsRegion(response, request, options)
  withExperimentCookie(response, experiment, request.nextUrl.protocol === 'https:')
  const secret = env.SUPABASE_SERVICE_ROLE_KEY
  if (secret) {
    withFirstTouch(response, request, { secret, allowed: analyticsCookiesAllowed(request, options), bot: isBotRequest(request), ownHost: site.brand.domain })
  }
}

export async function proxy(request: NextRequest, event?: NextFetchEvent) {
  // AI crawlers and other automated clients, reported to A7s after the response (never delays or
  // changes it; nothing without A7S_SECRET_KEY).
  reportA7sCrawler(request, event, () => serverEnv().A7S_SECRET_KEY)
  const early = earlyResponse(request)
  if (early) return early
  if (/^\/admin-media\/(references|prompt-lab)\//.test(request.nextUrl.pathname)) {
    const { referenceMedia } = await import('@/core/admin/reference-library/media-proxy')
    return referenceMedia(request)
  }
  if (requiresAffiliateProgram(request.nextUrl.pathname) && !(await isAffiliateEnabled())) {
    return notFoundResponse()
  }
  if (closedAddress(request)) return notFoundResponse()
  // /g/<id> (T108): a real 404 unless the gallery is open and shows the work.
  const workId = galleryWorkIdOf(request.nextUrl.pathname)
  if (workId !== null && !(workId && (await isShownWork(workId)))) return notFoundResponse()
  const env = serverEnv()
  // A/B experiments (ARCHITECTURE §16.5): on a surface's address, which option page answers. The
  // page itself stays prerendered; only this rewrite and the cookie differ per visitor.
  const experiment = await experimentRoute(request, experimentRegistry, env.VERCEL_ENV !== 'production')
  const response = captureCodeLink(request) ?? await proxyGate(request, {
    translatedPaths: site.locales.zhPaths,
    // A blog post or author may exist in one language only, and the proxy reads no database:
    // the saved-language redirect leaves the blog alone (the page's own switch knows).
    redirectPaths: site.locales.zhPaths.filter((path) => !isBlogPattern(path)),
    forward: experimentForward(experiment),
    // /generate/upload-test only under `next dev`.
    devPages: env.NODE_ENV === 'development',
    // /error-test, the error-boundary check, on local builds and the test site only.
    validationPages: env.VERCEL_ENV !== 'production',
    // Seals the proxy's session check for the page, so the page does not repeat it (ARCHITECTURE §7).
    identitySecret: env.SUPABASE_SERVICE_ROLE_KEY,
  })
  visitorCookies(response, request, experiment)
  await recordReferral(request, response)
  return withHostNoindex(response, request, hosts.canonicalHost)
}

// /ingest is the PostHog proxy (next.config.ts rewrites, only while PostHog is on): no session work for analytics beacons.
// fonts/ holds public, content-addressed font files only (MiSans, ARCHITECTURE §17; Instrument Serif).
// assets/ is the template-cover rewrite to the public bucket (ARCHITECTURE §8.3, T51).
// presized/ holds the build's fixed-width AVIF / WebP copies of public pictures (core/presized), which
// the image CDN fetches with its header: like the other static files, never a page.
// api/version is the open tabs' version check (T90): no session work, no locale routing.
// api/vitals takes the app pages' anonymous speed numbers: no session work, no cookies set or read.
// api/catalogue/public/ is Create's public catalogue file: edge-cached, so never a cookie on it.
// sw.js is the service worker (core/offline): public, no session work, no cookies.
export const config = {
  matcher: ['/((?!_next/static|_next/image|ingest/|assets/|presized/|api/version$|api/vitals$|api/catalogue/public/|sw\\.js$|fonts/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest|mp4|webm)$).*)'],
}
