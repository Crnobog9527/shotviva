'use client'

import { useRef, useState, type PointerEvent } from 'react'

// One finger (or the mouse) on the large view: a sideways swipe this long switches photo, a pull
// down this long closes it. While pulling down the photo follows the finger (`drop`). A second
// finger is a pinch: the gesture is dropped and the browser zooms.
const SWIPE = 48
const PULL = 96
// Movement past this is a drag, so the click that ends it is not also a tap on the backdrop.
const SLOP = 8

type Start = { x: number; y: number }

export function useZoomGestures(onStep: (by: 1 | -1) => void, onPull: () => void) {
  const start = useRef<Start | null>(null)
  const dragged = useRef(false)
  const [drop, setDrop] = useState(0)
  const end = () => {
    start.current = null
    setDrop(0)
  }
  const handlers = {
    onPointerDown(event: PointerEvent) {
      dragged.current = false
      start.current = event.isPrimary ? { x: event.clientX, y: event.clientY } : null
      if (!event.isPrimary) setDrop(0)
    },
    onPointerMove(event: PointerEvent) {
      const from = start.current
      if (!from || !event.isPrimary) return
      const dx = event.clientX - from.x
      const dy = event.clientY - from.y
      if (Math.abs(dx) > SLOP || Math.abs(dy) > SLOP) dragged.current = true
      setDrop(dy > 0 && dy > Math.abs(dx) ? dy : 0)
    },
    onPointerUp(event: PointerEvent) {
      const from = start.current
      end()
      if (!from || !event.isPrimary) return
      const dx = event.clientX - from.x
      const dy = event.clientY - from.y
      if (dy > PULL && dy > Math.abs(dx)) onPull()
      else if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) onStep(dx < 0 ? 1 : -1)
    },
    onPointerCancel: end,
  }
  // Whether the pointer just dragged (read once by the click that follows).
  const consumed = () => {
    const was = dragged.current
    dragged.current = false
    return was
  }
  return { handlers, drop, consumed }
}
