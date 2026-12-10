'use client'

import { useEffect, type RefObject } from 'react'

// The bottom strip of a screen, where the phone's language toast sits (core/i18n
// language-hint.css: 44px, 12px off the home-indicator inset), with room to spare.
const STRIP = 96

// While `ref` (the panel's primary and its notes) reaches into that strip, <html data-cta-low>
// tells the toast to step aside. Only phones act on the mark.
export function useLowCta(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const root = document.documentElement
    let observer: IntersectionObserver | undefined
    // The strip is cut from the viewport's height, which a phone's toolbars change.
    const watch = () => {
      observer?.disconnect()
      observer = new IntersectionObserver(
        ([entry]) => root.toggleAttribute('data-cta-low', entry.isIntersecting),
        { rootMargin: `-${Math.max(window.innerHeight - STRIP, 0)}px 0px 0px 0px` },
      )
      observer.observe(element)
    }
    watch()
    window.addEventListener('resize', watch)
    return () => {
      window.removeEventListener('resize', watch)
      observer?.disconnect()
      root.removeAttribute('data-cta-low')
    }
  }, [ref])
}
