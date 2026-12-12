import { hasSessionCookie } from '@/core/auth/session-hint'
import { localizePath, type Locale } from '@/core/i18n'

const routes = ['/login', '/signup', '/pricing']

function constrained() {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  return connection?.saveData || connection?.effectiveType === '2g' || connection?.effectiveType === 'slow-2g'
}

// router.prefetch returns void. Only advance after the previous route's response ends.
// A cache hit without a resource entry stops the optional work instead of guessing a delay.
export function scheduleHomePrefetch(locale: Locale, prefetch: (href: string) => void) {
  let index = 0
  let idle: number | undefined
  let observer: PerformanceObserver | undefined

  function next() {
    if (document.hidden || constrained() || hasSessionCookie(document.cookie)) return
    const href = routes[index++]
    if (index < routes.length) {
      const target = location.origin + localizePath(href, locale)
      observer = new PerformanceObserver((list) => {
        if (!list.getEntries().some((entry) => entry.name.startsWith(target + '?_rsc='))) return
        observer?.disconnect()
        queue()
      })
      observer.observe({ entryTypes: ['resource'] })
    }
    prefetch(href)
  }

  function queue() {
    idle = window.requestIdleCallback(next)
  }

  if (typeof window.requestIdleCallback !== 'function' || typeof PerformanceObserver === 'undefined') return
  if (document.readyState === 'complete') queue()
  else window.addEventListener('load', queue, { once: true })

  return () => {
    window.removeEventListener('load', queue)
    if (idle !== undefined) window.cancelIdleCallback(idle)
    observer?.disconnect()
  }
}
