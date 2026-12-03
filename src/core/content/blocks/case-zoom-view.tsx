'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'

import { useBackToClose } from '../../ui/use-back-to-close'
import { zoomGroupOf, type ZoomItem } from './case-zoom-group'
import type { ZoomLabels } from './case-zoom-labels'
import { ZoomClose, ZoomPicture, ZoomSwitch } from './case-zoom-parts'
import { useZoomGestures } from './use-zoom-gestures'

type Props = { trigger: HTMLElement; labels: ZoomLabels; onClose(): void }

// A native modal <dialog>: the page under it is inert, Tab stays inside, Esc asks it to close.
// Opening it focuses the switch of the photo on screen (showModal alone would focus the first
// switch, whichever photo was opened), or ✕ when there is no switch.
const DIALOG = { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none', margin: 0, padding: 0, border: 0, background: 'rgb(0 0 0 / 0.92)', color: '#fff', overscrollBehavior: 'contain' } as const
const FRAME = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  height: '100%',
  padding: 'max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left))',
} as const
// At the page's own scale the view reads one finger itself (swipe, pull: use-zoom-gestures.ts)
// and leaves only the pinch to the browser; pinched in, one finger pans the enlarged photo.
const TOUCH = { touchAction: 'pinch-zoom' } as const
const TOUCH_ZOOMED = { touchAction: 'pan-x pan-y pinch-zoom' } as const
const BAR = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 } as const
const STAGE = { flex: 1, minHeight: 0, display: 'grid', placeItems: 'center' } as const
const CAPTION = { maxWidth: '72ch', margin: '0 auto', textAlign: 'center', font: '400 14px/1.4 var(--font-sans)', color: 'rgb(255 255 255 / 0.78)' } as const

// Marks the parts a tap on closes the view: everything but the photo, the caption and the buttons.
const BACKDROP = { 'data-backdrop': '' }
const onBackdrop = (event: MouseEvent) => event.target instanceof HTMLElement && event.target.dataset.backdrop !== undefined

// The scroll under a modal stays put on phones too (a dialog does not stop the page scrolling).
function useScrollLock() {
  useEffect(() => {
    const root = document.documentElement
    const was = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = was
    }
  }, [])
}

// The large view of the landing pages' case photos (case-zoom.tsx): the whole photo, uncropped,
// at its full stored size, with a switch to the other photos of its pair or demo (also the arrow
// keys and a sideways swipe). ✕, Esc, a tap beside the photo, a pull down and the phone's Back
// all close it, and every way out leaves the history as it was.
export function CaseZoomView({ trigger, labels, onClose }: Props) {
  // The photos are read once, when the view opens: the page under a modal does not change.
  const [{ items, index: start }] = useState(() => zoomGroupOf(trigger) ?? { items: [] as ZoomItem[], index: 0 })
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [index, setIndex] = useState(start)
  const back = useBackToClose(onClose)
  // Every way out runs once: a second history step back would leave the page.
  const left = useRef(false)
  const leave = () => {
    if (left.current) return
    left.current = true
    back()
  }
  const step = (by: 1 | -1) => setIndex((at) => (at + by + items.length) % items.length)
  const gestures = useZoomGestures(step, leave)
  useScrollLock()
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    node?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
    return () => {
      left.current = true
      if (node?.open) node.close()
    }
  }, [])
  const onKeyDown = (event: KeyboardEvent) => {
    if (items.length > 1 && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) step(event.key === 'ArrowRight' ? 1 : -1)
  }
  const onClick = (event: MouseEvent) => {
    if (!gestures.consumed() && onBackdrop(event)) leave()
  }
  const item = items[index] ?? items[0]
  if (!item) return null
  return (
    <dialog ref={dialog} aria-labelledby={titleId} style={DIALOG} onClose={leave} onKeyDown={onKeyDown} onClick={onClick}>
      <div {...BACKDROP} style={{ ...FRAME, ...(gestures.zoomed ? TOUCH_ZOOMED : TOUCH) }} {...gestures.handlers}>
        <h2 id={titleId} className="sr-only">
          {labels.title}
        </h2>
        <div {...BACKDROP} style={BAR}>
          {items.length > 1 ? <ZoomSwitch items={items} index={index} label={labels.switch} onPick={setIndex} /> : null}
          <ZoomClose label={labels.close} onClose={leave} />
        </div>
        <div {...BACKDROP} style={STAGE}>
          <ZoomPicture item={item} drop={gestures.drop} />
        </div>
        <p style={CAPTION} aria-live="polite">
          {item.alt}
        </p>
      </div>
    </dialog>
  )
}
