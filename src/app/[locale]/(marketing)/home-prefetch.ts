import { hasSessionCookie } from '@/core/auth/session-hint'
import { localizePath, type Locale } from '@/core/i18n'

// This build splits a cold login into the route tree, shared auth layout and page.
// Signup reuses that layout. Never advance on the tree alone. Recheck the network
// trace if the auth layout or Next's segment prefetch strategy changes.
const routes = [
  { href: '/login', responses: 3 },
  { href: '/signup', responses: 2 },
  { href: '/pricing', responses: 0 },
]

function constrained() {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  return connection?.saveData || connection?.effectiveType === '2g' || connection?.effectiveType === 'slow-2g'
}

// router.prefetch returns void. Only advance after the previous route's segments finish.
// A cache hit without a resource entry stops the optional work instead of guessing a delay.
export function scheduleHomePrefetch(locale: Locale, prefetch: (href: string) => void) {
  let index = 0
  let delay: number | undefined
  let idle: number | undefined
  let observer: PerformanceObserver | undefined

  function next() {
    if (document.hidden || constrained() || hasSessionCookie(document.cookie)) return
    const { href, responses } = routes[index++]
    if (responses) {
      let remaining = responses
      const target = location.origin + localizePath(href, locale)
      observer = new PerformanceObserver((list) => {
        remaining -= list.getEntries().filter((entry) => entry.name.startsWith(target + '?_rsc=')).length
        if (remaining > 0) return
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

  // Load and the first idle slot can both fall during the initial burst of
  // font and hydration work. Give the home page a head start, then wait for idle.
  function afterLoad() {
    delay = window.setTimeout(queue, 1000)
  }

  if (typeof window.requestIdleCallback !== 'function' || typeof PerformanceObserver === 'undefined') return
  if (document.readyState === 'complete') afterLoad()
  else window.addEventListener('load', afterLoad, { once: true })

  return () => {
    window.removeEventListener('load', afterLoad)
    window.clearTimeout(delay)
    if (idle !== undefined) window.cancelIdleCallback(idle)
    observer?.disconnect()
  }
}
