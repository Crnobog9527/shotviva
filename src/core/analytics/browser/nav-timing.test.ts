import { beforeEach, describe, expect, it } from 'vitest'

import { MAX_MS, navTimingBucket, resetNavTimingForTest, routePattern, startNavTiming, type NavEnv, type NavTimingReport } from './nav-timing'

// A browser stand-in: a clock moved by hand, one interval and one observer.
function fakeEnv(path: string) {
  const state = { now: 0, path, hidden: false, tick: null as null | (() => void), change: null as null | (() => void), stopped: 0 }
  const env: NavEnv = {
    now: () => state.now,
    pathname: () => state.path,
    observe: (onChange) => ((state.change = onChange), () => void (state.change = null, state.stopped++)),
    every: (_ms, tick) => ((state.tick = tick), () => void ((state.tick = null), state.stopped++)),
    hidden: () => state.hidden,
  }
  // Move the clock in 100 ms ticks to `to`, running the interval at each.
  const advance = (to: number) => {
    while (state.now < to && state.tick) {
      state.now = Math.min(to, state.now + 100)
      state.tick?.()
    }
    state.now = to
  }
  const mutate = () => state.change?.()
  return { env, state, advance, mutate }
}

beforeEach(() => resetNavTimingForTest())

describe('routePattern', () => {
  it('drops the language prefix and keeps plain page names', () => {
    expect(routePattern('/zh')).toBe('/')
    expect(routePattern('/')).toBe('/')
    expect(routePattern('/zh/pricing')).toBe('/pricing')
    expect(routePattern('/partners/apply')).toBe('/partners/apply')
    expect(routePattern('/zh/blog/how-to-photograph-food')).toBe('/blog/how-to-photograph-food')
  })

  it('never keeps an id: share links, templates, works, invites', () => {
    expect(routePattern('/zh/s/t/abcdefghijkl')).toBe('/s/t/[id]')
    expect(routePattern('/s/w/0123456789abcdef0123456789abcdef')).toBe('/s/w/[id]')
    expect(routePattern('/zh/t/hotel-render-gate')).toBe('/t/[id]')
    expect(routePattern('/g/3f2a9b10-aaaa-bbbb-cccc-0123456789ab')).toBe('/g/[id]')
    expect(routePattern('/join/org/secret-token')).toBe('/join/[id]/[id]')
    expect(routePattern('/zh/photos/3f2a9b10')).toBe('/photos/[id]')
    expect(routePattern('/generate/batch')).toBe('/generate/batch')
    expect(routePattern('/x/hero/option2')).toBe('/x/hero/[id]')
  })
})

describe('navTimingBucket', () => {
  it('puts each duration in one bucket', () => {
    expect([0, 299, 300, 999, 1000, 3999, 7999, 8000, MAX_MS].map(navTimingBucket)).toEqual([
      'lt300', 'lt300', '300_600', '600_1000', '1000_2000', '2000_4000', '4000_8000', 'ge8000', 'ge8000',
    ])
  })
})

describe('startNavTiming', () => {
  it('measures from the click until the new page has stopped changing', () => {
    const { env, state, advance, mutate } = fakeEnv('/zh')
    const reports: NavTimingReport[] = []
    startNavTiming('/zh/pricing', 'push', (r) => reports.push(r), env)
    advance(950)
    state.path = '/zh/pricing'
    mutate() // the commit at 950
    advance(1200)
    mutate() // streamed content at 1200
    advance(1600)
    expect(reports).toEqual([])
    advance(1800)
    expect(reports).toEqual([{ route: '/pricing', from_route: '/', nav_type: 'push', ms: 1200, bucket: '1000_2000', timed_out: false }])
    expect(state.tick).toBeNull()
    expect(state.change).toBeNull()
  })

  it('does not end before the address changes, however quiet the old page is', () => {
    const { env, state, advance, mutate } = fakeEnv('/')
    const reports: NavTimingReport[] = []
    startNavTiming('https://shotviva.com/login?next=/generate', 'push', (r) => reports.push(r), env)
    advance(3000)
    expect(reports).toEqual([])
    state.path = '/login'
    mutate()
    advance(3600)
    expect(reports.map((r) => [r.route, r.ms])).toEqual([['/login', 3000]])
  })

  it('reports a page that never settles as MAX_MS, timed out', () => {
    const { env, state, advance, mutate } = fakeEnv('/zh')
    const reports: NavTimingReport[] = []
    startNavTiming('/zh/ai-restaurant-menu', 'push', (r) => reports.push(r), env)
    state.path = '/zh/ai-restaurant-menu'
    for (let t = 100; t <= MAX_MS + 200; t += 100) {
      mutate()
      advance(t)
    }
    expect(reports).toEqual([{ route: '/ai-restaurant-menu', from_route: '/', nav_type: 'push', ms: MAX_MS, bucket: 'ge8000', timed_out: true }])
  })

})

describe('startNavTiming: late load and ignored moves', () => {
  it('times from the start its caller read, before this module had loaded', () => {
    const { env, state, advance, mutate } = fakeEnv('/zh/pricing')
    const reports: NavTimingReport[] = []
    state.now = 400
    // The click was at 0 on /zh; the module loaded at 400, after the new address was showing.
    startNavTiming('/zh/pricing', 'push', (r) => reports.push(r), env, { at: 0, from: '/zh' })
    advance(600)
    mutate()
    advance(1200)
    expect(reports.map((r) => [r.from_route, r.route, r.ms])).toEqual([['/', '/pricing', 600]])
  })

  it('drops a move the module loaded too late for, that had already landed, and passes on where it landed', () => {
    const { env, state } = fakeEnv('/zh/pricing')
    const reports: NavTimingReport[] = []
    const landed: string[] = []
    state.now = 400
    startNavTiming('/zh/pricing', 'push', (r) => reports.push(r), env, { at: 0, from: '/zh', late: true, landed: (p) => landed.push(p) })
    expect(state.tick).toBeNull()
    expect(landed).toEqual(['/zh/pricing'])
    expect(reports).toEqual([])
  })

  it('still times a late-loaded move that has not landed yet (its start was read on time)', () => {
    const { env, state, advance, mutate } = fakeEnv('/zh')
    const reports: NavTimingReport[] = []
    state.now = 300
    startNavTiming('/zh/login', 'push', (r) => reports.push(r), env, { at: 0, from: '/zh', late: true })
    advance(900)
    state.path = '/zh/login'
    mutate()
    advance(1500)
    expect(reports.map((r) => [r.route, r.ms])).toEqual([['/login', 900]])
  })

  it('ignores a query or hash change on the same page and unknown kinds of move', () => {
    const { env, state } = fakeEnv('/zh')
    startNavTiming('/zh?open=abc', 'push', () => {}, env)
    startNavTiming('/zh#templates', 'replace', () => {}, env)
    startNavTiming('/zh/pricing', 'prefetch', () => {}, env)
    expect(state.tick).toBeNull()
  })

  it('keeps only the last of two quick moves, and drops a move when the tab is hidden', () => {
    const first = fakeEnv('/zh')
    const reports: NavTimingReport[] = []
    startNavTiming('/zh/pricing', 'push', (r) => reports.push(r), first.env)
    first.advance(200)
    const second = fakeEnv('/zh')
    startNavTiming('/zh/login', 'push', (r) => reports.push(r), second.env)
    expect(first.state.tick).toBeNull()
    second.state.hidden = true
    second.advance(400)
    expect(second.state.tick).toBeNull()
    expect(reports).toEqual([])
  })
})

describe('startNavTiming: back / forward and redirects', () => {
  it('times back / forward, whose address has changed before the move is reported', () => {
    const { env, advance, mutate } = fakeEnv('/zh')
    const reports: NavTimingReport[] = []
    const landed: string[] = []
    // Back from /zh/pricing to /zh: Next reports it after popstate, the address already /zh.
    startNavTiming('/zh', 'traverse', (r) => reports.push(r), env, { from: '/zh/pricing', landed: (p) => landed.push(p) })
    advance(100)
    expect(landed).toEqual(['/zh'])
    advance(250)
    mutate() // the old page's content swapped in at 250
    advance(900)
    expect(reports).toEqual([{ route: '/', from_route: '/pricing', nav_type: 'traverse', ms: 250, bucket: 'lt300', timed_out: false }])
  })

  it('times a redirected move to the page it landed on', () => {
    const { env, state, advance, mutate } = fakeEnv('/zh')
    const reports: NavTimingReport[] = []
    // Signed out: /zh/generate sends the visitor to /zh/login.
    startNavTiming('/zh/generate', 'push', (r) => reports.push(r), env)
    advance(1200)
    state.path = '/zh/login'
    mutate()
    advance(1800)
    expect(reports).toEqual([{ route: '/login', from_route: '/', nav_type: 'push', ms: 1200, bucket: '1000_2000', timed_out: false }])
  })

  it('sends nothing for a move that never landed', () => {
    const { env, state, advance } = fakeEnv('/zh')
    const reports: NavTimingReport[] = []
    startNavTiming('/zh/pricing', 'push', (r) => reports.push(r), env)
    advance(MAX_MS + 300)
    expect(reports).toEqual([])
    expect(state.tick).toBeNull()
  })

  it('passes on where a move landed when the tab goes to the background', () => {
    const { env, state, advance } = fakeEnv('/zh')
    const reports: NavTimingReport[] = []
    const landed: string[] = []
    startNavTiming('/zh/pricing', 'push', (r) => reports.push(r), env, { landed: (p) => landed.push(p) })
    state.path = '/zh/pricing'
    state.hidden = true
    advance(100)
    expect(reports).toEqual([])
    expect(landed).toEqual(['/zh/pricing'])
    expect(state.tick).toBeNull()
  })
})
