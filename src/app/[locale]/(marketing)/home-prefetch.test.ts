import { afterEach, expect, it, vi } from 'vitest'

import { scheduleHomePrefetch } from './home-prefetch'
import { warmStaticPage } from './warm-static-page'

vi.mock('./warm-static-page', () => ({ warmStaticPage: vi.fn() }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

function browser(readyState = 'complete') {
  vi.useFakeTimers()
  vi.mocked(warmStaticPage).mockResolvedValue(true)
  const connection = { effectiveType: '4g', saveData: false }
  const events = new EventTarget()
  const idle = vi.fn<(callback: () => void) => number>().mockReturnValue(5)
  const cancel = vi.fn()
  const disconnect = vi.fn()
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
  const finish = (path: string) => report({ getEntries: () => [{ name: location.origin + path + '?_rsc=a' }] })
  const run = async () => {
    vi.advanceTimersByTime(1000)
    idle.mock.calls.at(-1)![0]()
    await vi.dynamicImportSettled()
  }
  return { events, idle, run, finish, connection, cancel, disconnect }
}

it.each(['zh', 'en'] as const)('waits for load and idle and serializes three %s Flight requests', async (locale) => {
  const { events, idle, run, finish } = browser('loading')
  const prefix = locale === 'zh' ? '/zh' : ''
  scheduleHomePrefetch(locale)
  expect(idle).not.toHaveBeenCalled()
  events.dispatchEvent(new Event('load'))
  vi.advanceTimersByTime(999)
  expect(idle).not.toHaveBeenCalled()
  expect(warmStaticPage).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  const paths = ['/login', '/signup', '/pricing'].map((path) => prefix + path)
  for (const [i, path] of paths.entries()) {
    expect(idle).toHaveBeenCalledTimes(i + 1)
    await run()
    expect(warmStaticPage).toHaveBeenNthCalledWith(i + 1, path, expect.any(AbortSignal))
    finish(path + '-other')
    await Promise.resolve()
    expect(idle).toHaveBeenCalledTimes(i + 1)
    finish(path)
    await Promise.resolve()
  }
  expect(idle).toHaveBeenCalledTimes(3)
})

it.each([{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }])('skips %o', async (network) => {
  const { run, connection } = browser()
  Object.assign(connection, network)
  scheduleHomePrefetch('en')
  await run()
  expect(warmStaticPage).not.toHaveBeenCalled()
})

it('rechecks the connection between routes', async () => {
  const { run, finish, connection } = browser()
  scheduleHomePrefetch('en')
  await run()
  finish('/login')
  await Promise.resolve()
  connection.saveData = true
  await run()
  expect(warmStaticPage).toHaveBeenCalledOnce()
})

it('avoids member redirects', async () => {
  const { run } = browser()
  document.cookie = 'sb-example-auth-token=present'
  scheduleHomePrefetch('en')
  await run()
  expect(warmStaticPage).not.toHaveBeenCalled()
})

it('skips browsers without idle callbacks', () => {
  browser()
  Object.assign(window, { requestIdleCallback: undefined })
  expect(scheduleHomePrefetch('en')).toBeUndefined()
})

it('cancels load, delay, idle and in-flight work when leaving home', async () => {
  const { events, idle, cancel, run, disconnect } = browser('loading')
  scheduleHomePrefetch('en')?.()
  events.dispatchEvent(new Event('load'))
  const cancelDelay = scheduleHomePrefetch('en')
  events.dispatchEvent(new Event('load'))
  cancelDelay?.()
  vi.advanceTimersByTime(1000)
  expect(idle).not.toHaveBeenCalled()
  const stop = scheduleHomePrefetch('en')
  events.dispatchEvent(new Event('load'))
  await run()
  stop?.()
  expect(vi.mocked(warmStaticPage).mock.calls[0][1].aborted).toBe(true)
  expect(cancel).toHaveBeenCalledWith(5)
  expect(disconnect).toHaveBeenCalledOnce()
})
