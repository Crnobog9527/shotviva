import { afterEach, expect, it, vi } from 'vitest'

import { scheduleHomePrefetch } from './home-prefetch'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function browser(readyState = 'complete') {
  vi.useFakeTimers()
  const connection = { effectiveType: '4g', saveData: false }
  const events = new EventTarget()
  const idle = vi.fn<(callback: () => void) => number>().mockReturnValue(5)
  const cancel = vi.fn()
  const disconnect = vi.fn()
  const prefetch = vi.fn()
  let report: (entries: { getEntries: () => { name: string }[] }) => void
  vi.stubGlobal('PerformanceObserver', class {
    constructor(callback: typeof report) { report = callback }
    observe() {}
    disconnect = disconnect
  })
  vi.stubGlobal('location', { origin: 'https://example.org' })
  vi.stubGlobal('document', { readyState, cookie: '' })
  vi.stubGlobal('navigator', { connection })
  vi.stubGlobal('window', Object.assign(events, { setTimeout, clearTimeout, requestIdleCallback: idle, cancelIdleCallback: cancel }))
  const finish = (...paths: string[]) => report({ getEntries: () => paths.map((path) => ({ name: location.origin + path })) })
  const run = () => {
    vi.advanceTimersByTime(1000)
    idle.mock.calls.at(-1)![0]()
  }
  return { events, idle, run, finish, prefetch, connection, cancel, disconnect }
}

it('waits for load, then a fresh idle slot after each localized response', () => {
  const { events, idle, run, finish, prefetch } = browser('loading')
  scheduleHomePrefetch('zh', prefetch)
  expect(idle).not.toHaveBeenCalled()
  events.dispatchEvent(new Event('load'))
  vi.advanceTimersByTime(999)
  expect(idle).not.toHaveBeenCalled()
  expect(prefetch).not.toHaveBeenCalled()
  run()
  finish('/login?_rsc=a')
  finish('/zh/login-extra?_rsc=a')
  expect(idle).toHaveBeenCalledTimes(1)
  finish('/zh/login?_rsc=tree')
  expect(idle).toHaveBeenCalledTimes(1)
  finish('/zh/login?_rsc=page', '/zh/login?_rsc=layout')
  expect(idle).toHaveBeenCalledTimes(2)
  expect(prefetch.mock.calls).toEqual([['/login']])
  run()
  finish('/zh/signup?_rsc=tree')
  expect(idle).toHaveBeenCalledTimes(2)
  finish('/zh/signup?_rsc=page')
  expect(idle).toHaveBeenCalledTimes(3)
  run()
  expect(prefetch.mock.calls).toEqual([['/login'], ['/signup'], ['/pricing']])
  expect(idle).toHaveBeenCalledTimes(3)
})

it.each([{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }])('skips %o', (network) => {
  const { run, prefetch, connection } = browser()
  Object.assign(connection, network)
  scheduleHomePrefetch('en', prefetch)
  run()
  expect(prefetch).not.toHaveBeenCalled()
})

it('rechecks the connection on each idle callback', () => {
  const { run, finish, prefetch, connection } = browser()
  scheduleHomePrefetch('en', prefetch)
  run()
  finish('/login?_rsc=tree', '/login?_rsc=layout', '/login?_rsc=page')
  connection.saveData = true
  run()
  expect(prefetch.mock.calls).toEqual([['/login']])
})

it('avoids member redirects', () => {
  const { run, prefetch } = browser()
  document.cookie = 'sb-example-auth-token=present'
  scheduleHomePrefetch('en', prefetch)
  run()
  expect(prefetch).not.toHaveBeenCalled()
})

it('cleans up on leaving the home page', () => {
  const { events, idle, cancel, run, disconnect, prefetch } = browser('loading')
  scheduleHomePrefetch('en', prefetch)?.()
  events.dispatchEvent(new Event('load'))
  expect(idle).not.toHaveBeenCalled()
  const cancelDelay = scheduleHomePrefetch('en', prefetch)
  events.dispatchEvent(new Event('load'))
  cancelDelay?.()
  vi.advanceTimersByTime(1000)
  expect(idle).not.toHaveBeenCalled()
  const stop = scheduleHomePrefetch('en', prefetch)
  events.dispatchEvent(new Event('load'))
  run()
  stop?.()
  expect(cancel).toHaveBeenCalledWith(5)
  expect(disconnect).toHaveBeenCalledOnce()
})

it('does not substitute a timer when the browser cannot signal idle time', () => {
  const { prefetch } = browser()
  Object.assign(window, { requestIdleCallback: undefined })
  expect(scheduleHomePrefetch('en', prefetch)).toBeUndefined()
  expect(prefetch).not.toHaveBeenCalled()
})

it('stops if the page becomes hidden while waiting for idle time', () => {
  const { run, prefetch } = browser()
  scheduleHomePrefetch('en', prefetch)
  Object.assign(document, { hidden: true })
  run()
  expect(prefetch).not.toHaveBeenCalled()
})
