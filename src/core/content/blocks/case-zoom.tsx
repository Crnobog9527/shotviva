'use client'

import { lazy, Suspense, useEffect, useState } from 'react'

import type { ZoomLabels } from './case-zoom-labels'

// The large view's code and its pictures load only when someone opens it (or, for the code,
// points at or focuses a case photo first, so a tap rarely waits for it); the page's first load
// carries this listener only.
const loadView = () => import('./case-zoom-view')
const CaseZoomView = lazy(() => loadView().then((module) => ({ default: module.CaseZoomView })))

// The zoom buttons (zoom-button.tsx). Which photos the view shows is read in its own chunk.
const triggerOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[data-zoom]') : null)

// One per landing page: a tap on any case photo's zoom button (zoom-button.tsx) opens the large
// view on that photo, with the rest of its pair or demo a tap away. Closing hands the focus back
// to the button that opened it.
export function CaseZoom({ labels }: { labels: ZoomLabels }) {
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const next = triggerOf(event.target)
      if (!next) return
      event.preventDefault()
      setTrigger(next)
    }
    const warm = (event: Event) => {
      if (triggerOf(event.target)) void loadView()
    }
    document.addEventListener('click', onClick)
    document.addEventListener('pointerover', warm, { passive: true })
    document.addEventListener('focusin', warm)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('pointerover', warm)
      document.removeEventListener('focusin', warm)
    }
  }, [])
  if (!trigger) return null
  const close = () => {
    setTrigger(null)
    trigger.focus({ preventScroll: true })
  }
  return (
    <Suspense fallback={null}>
      <CaseZoomView trigger={trigger} labels={labels} onClose={close} />
    </Suspense>
  )
}
