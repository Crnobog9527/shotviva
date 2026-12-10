// How long a click inside the site takes to show the new page (cn-nav-speed plan item G,
// Owner 2026-12-10): from Next's router transition start (the click, or back / forward) until the
// address shows the new page and its content has stopped changing for QUIET_MS. Sent as the
// dictionary event `nav_timing` (ARCHITECTURE §16.2), which PVUV keeps with the page and country,
// so the p75 of a move between pages can be read by country. PVUV's own Web Vitals only measure
// full page loads.
//
// Only what the dictionary allows: the two routes as patterns (a share link's id, a template or
// work id never leaves the browser), whole milliseconds and a bucket. The event is dropped on the
// pages PVUV must not measure (client.ts track), so a move into the signed-in app is not counted.

// Content still streaming in (a Suspense boundary filling) counts as part of the move; the page is
// settled once nothing in it has changed for this long.
export const QUIET_MS = 500
// A move still not settled after this is reported as this long (a page that keeps changing by
// itself, a carousel, would otherwise never end).
export const MAX_MS = 15_000
const CHECK_EVERY_MS = 100

export const NAV_TIMING_BUCKETS = ['lt300', '300_600', '600_1000', '1000_2000', '2000_4000', '4000_8000', 'ge8000'] as const
export type NavTimingBucket = (typeof NAV_TIMING_BUCKETS)[number]
const BUCKET_UPPER = [300, 600, 1000, 2000, 4000, 8000]

export function navTimingBucket(ms: number): NavTimingBucket {
  const index = BUCKET_UPPER.findIndex((upper) => ms < upper)
  return NAV_TIMING_BUCKETS[index === -1 ? NAV_TIMING_BUCKETS.length - 1 : index]
}

export const NAV_TYPES = ['push', 'replace', 'traverse'] as const
export type NavType = (typeof NAV_TYPES)[number]

// The segments after these first segments are ids: share links (/s/t/<id>, /s/w/<id>, a key to
// the share), templates (/t), works (/g), invites (/join), a work (/photos/<id>), a template's
// workspace (/generate/<id>), a poster template (/posters/<id>), wishlist requests.
const ID_AFTER: Record<string, number> = { s: 2, t: 1, g: 1, join: 1, photos: 1, generate: 1, posters: 1, wishlist: 1 }
// A plain word segment (a blog slug, /partners/apply): kept. Anything with a digit, an
// underscore or an unusual length becomes [id].
const WORD = /^[a-z]+(?:-[a-z]+)*$/

// The path without its language prefix, with ids replaced: /zh/s/w/3f2a… → /s/w/[id].
export function routePattern(pathname: string): string {
  const segments = pathname.toLowerCase().split('/').filter(Boolean)
  if (segments[0] === 'zh') segments.shift()
  const keep = ID_AFTER[segments[0] ?? ''] ?? Infinity
  const out = segments.slice(0, 6).map((segment, index) => {
    if (index === 0) return WORD.test(segment) && segment.length <= 40 ? segment : '[id]'
    if (index >= keep) return segment === 'new' || segment === 'mine' || segment === 'batch' ? segment : '[id]'
    return WORD.test(segment) && segment.length <= 40 ? segment : '[id]'
  })
  return `/${out.join('/')}`
}

export type NavTimingReport = { route: string; from_route: string; nav_type: NavType; ms: number; bucket: NavTimingBucket; timed_out: boolean }

// What the measurement needs from the browser, so the tests can drive it.
export type NavEnv = {
  now: () => number
  pathname: () => string
  observe: (onChange: () => void) => () => void
  every: (ms: number, tick: () => void) => () => void
  hidden: () => boolean
}

export function browserNavEnv(): NavEnv {
  return {
    now: () => performance.now(),
    pathname: () => window.location.pathname,
    observe: (onChange) => {
      const observer = new MutationObserver(onChange)
      observer.observe(document.body, { childList: true, subtree: true, characterData: true })
      return () => observer.disconnect()
    },
    every: (ms, tick) => {
      const id = window.setInterval(tick, ms)
      return () => window.clearInterval(id)
    },
    hidden: () => document.visibilityState === 'hidden',
  }
}

let stopCurrent: (() => void) | null = null

// Called from Next's onRouterTransitionStart. A move to the same path (a query or hash change) is
// not a new page; a second move before the first settled replaces it (only the last is sent);
// a tab that goes to the background stops it (its timers no longer run on time).
// `started`: when the move began and the page it left, read by the caller at that moment (this
// module may load a little later); taken from env when absent.
export function startNavTiming(
  href: string,
  navigationType: string,
  report: (timing: NavTimingReport) => void,
  env: NavEnv,
  started?: { at: number; from: string },
): void {
  stopCurrent?.()
  stopCurrent = null
  const from = started?.from ?? env.pathname()
  let target: string
  try {
    target = new URL(href, 'https://site.invalid' + from).pathname
  } catch {
    return
  }
  if (target === from || !(NAV_TYPES as readonly string[]).includes(navigationType)) return
  const start = started?.at ?? env.now()
  let committedAt: number | null = null
  // From when this module is watching: a move it started late for is not ended by the quiet before.
  let lastChange = env.now()
  const stopObserving = env.observe(() => {
    lastChange = env.now()
  })
  const stopTicking = env.every(CHECK_EVERY_MS, () => {
    const now = env.now()
    if (env.hidden()) return stop()
    if (committedAt === null && env.pathname() === target) committedAt = now
    if (now - start >= MAX_MS) return finish(MAX_MS, true)
    // The new page's commit changes the document, so the last change is the settled moment; the
    // tick that saw the new address (up to CHECK_EVERY_MS late) only stands in when none was seen.
    if (committedAt !== null && now - lastChange >= QUIET_MS) finish((lastChange > start ? lastChange : committedAt) - start, false)
  })
  function stop() {
    stopObserving()
    stopTicking()
    if (stopCurrent === stop) stopCurrent = null
  }
  function finish(elapsed: number, timedOut: boolean) {
    stop()
    const ms = Math.max(0, Math.round(elapsed))
    report({ route: routePattern(target), from_route: routePattern(from), nav_type: navigationType as NavType, ms, bucket: navTimingBucket(ms), timed_out: timedOut })
  }
  stopCurrent = stop
}

// Tests only.
export function resetNavTimingForTest(): void {
  stopCurrent?.()
  stopCurrent = null
}
