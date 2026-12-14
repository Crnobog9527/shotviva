import { hasSessionCookie } from '@/core/auth/session-hint'
import { localizePath, type Locale } from '@/core/i18n'

const routes = ['/login', '/signup', '/pricing']

function allowed() {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  return !document.hidden && !hasSessionCookie(document.cookie) && !connection?.saveData &&
    connection?.effectiveType !== '2g' && connection?.effectiveType !== 'slow-2g'
}

export function scheduleHomePrefetch(locale: Locale) {
  if (typeof window.requestIdleCallback !== 'function' || typeof PerformanceObserver === 'undefined') return
  const controller = new AbortController()
  const { signal } = controller
  let index = 0
  let delay: number | undefined
  let idle: number | undefined
  let observer: PerformanceObserver | undefined

  async function next() {
    if (!allowed() || signal.aborted) return
    const { warmStaticPage } = await import('./warm-static-page')
    if (!allowed() || signal.aborted) return
    const path = localizePath(routes[index++], locale)
    // Flight can resolve before the body finishes streaming. Require both a
    // successful cache write and the end of this resource before moving on.
    const finished = new Promise<void>((resolve) => {
      observer = new PerformanceObserver((list) => {
        if (list.getEntries().some((entry) => entry.name.startsWith(location.origin + path + '?_rsc='))) resolve()
      })
      observer.observe({ entryTypes: ['resource'] })
    })
    if (!await warmStaticPage(path, signal)) return observer?.disconnect()
    await finished
    observer?.disconnect()
    if (index < routes.length && !signal.aborted) queue()
  }

  function queue() {
    idle = window.requestIdleCallback(() => {
      void next().catch(() => observer?.disconnect())
    })
  }

  function afterLoad() {
    delay = window.setTimeout(queue, 1000)
  }

  if (document.readyState === 'complete') afterLoad()
  else window.addEventListener('load', afterLoad, { once: true })
  return () => {
    controller.abort()
    window.removeEventListener('load', afterLoad)
    window.clearTimeout(delay)
    if (idle !== undefined) window.cancelIdleCallback(idle)
    observer?.disconnect()
  }
}
