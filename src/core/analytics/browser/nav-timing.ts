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

import { pageLeft } from './nav-from'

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

// What the caller read at the moment the move began (this module may load a little later):
// at: the start time; from: the page being left, as the caller last saw one land (for back /
// forward the address has already changed when Next reports the move); late: this module was not
// loaded yet; landed: told the new path once the move has landed, so the caller knows the next
// move's `from`.
function targetPath(href: string, from: string): string | null {
  try {
    return new URL(href, 'https://site.invalid' + from).pathname
  } catch {
    return null
  }
}

const isNewPage = (target: string | null, from: string, navigationType: string) =>
  target !== null && target !== from && (NAV_TYPES as readonly string[]).includes(navigationType)

// Loaded too late: the move had landed before this module could watch it (its time would be the
// module's download). Not timed; the caller still learns where it landed.
function landedBeforeWatching(started: NavStart, env: NavEnv, from: string): boolean {
  if (!started.late || env.pathname() === from) return false
  started.landed?.(env.pathname())
  return true
}

export type NavStart = { at?: number; from?: string; late?: boolean; landed?: (pathname: string) => void }

// Called from Next's onRouterTransitionStart.
// - A move to the same path (a query or hash change) is not a new page.
// - The move has landed once the address differs from the page left, wherever it landed: a
//   redirect (signed out → /login, a language redirect) is timed to the page it reached, and that
//   page is the route reported.
// - Not sent: a move that never landed within MAX_MS; a move replaced by a quicker second one
//   (only the last is sent); a move in a tab that went to the background (its timers no longer run
//   on time); and a move this module loaded too late for, that had already landed when it started
//   watching (its time would be the module's download).
export function startNavTiming(href: string, navigationType: string, report: (timing: NavTimingReport) => void, env: NavEnv, started: NavStart = {}): void {
  stopCurrent?.()
  stopCurrent = null
  const from = started.from ?? env.pathname()
  if (!isNewPage(targetPath(href, from), from, navigationType) || landedBeforeWatching(started, env, from)) return
  const start = started.at ?? env.now()
  let committedAt: number | null = null
  // From when this module is watching: a move it started late for is not ended by the quiet before.
  let lastChange = env.now()
  const stopObserving = env.observe(() => {
    lastChange = env.now()
  })
  const tick = () => {
    const now = env.now()
    if (env.hidden()) return stopHidden()
    if (committedAt === null && env.pathname() !== from) {
      committedAt = now
      started.landed?.(env.pathname())
    }
    if (now - start >= MAX_MS) return committedAt === null ? stop() : finish(MAX_MS, true)
    // The new page's commit changes the document, so the last change is the settled moment; the
    // tick that saw the new address (up to CHECK_EVERY_MS late) only stands in when none was seen.
    if (committedAt !== null && now - lastChange >= QUIET_MS) finish((lastChange > start ? lastChange : committedAt) - start, false)
  }
  const stopTicking = env.every(CHECK_EVERY_MS, tick)
  // Not timed any more, but where it has landed so far is still the next move's `from`.
  function stopHidden() {
    if (env.pathname() !== from) started.landed?.(env.pathname())
    stop()
  }
  function stop() {
    stopObserving()
    stopTicking()
    if (stopCurrent === stop) stopCurrent = null
  }
  function finish(elapsed: number, timedOut: boolean) {
    stop()
    const ms = Math.max(0, Math.round(elapsed))
    report({ route: routePattern(env.pathname()), from_route: routePattern(from), nav_type: navigationType as NavType, ms, bucket: navTimingBucket(ms), timed_out: timedOut })
  }
  stopCurrent = stop
}

// The path the last timed move landed on, kept for back / forward (nav-from.ts). Seeded with the
// address when this module loads (after the page's load, or at the first move).
let remembered: string | null = typeof window === 'undefined' ? null : window.location.pathname

// client.ts's entry: what it read synchronously at the move's start, handed over once this module
// has loaded (in the order the moves began).
export function timeMove(href: string, navigationType: string, at: number, address: string, late: boolean, report: (timing: NavTimingReport) => void): void {
  const left = pageLeft(navigationType, address, remembered)
  remembered = left.remember
  startNavTiming(href, navigationType, report, browserNavEnv(), { at, from: left.from, late, landed: (pathname) => void (remembered = pathname) })
}

// Tests only.
export function resetNavTimingForTest(): void {
  remembered = null
  stopCurrent?.()
  stopCurrent = null
}
