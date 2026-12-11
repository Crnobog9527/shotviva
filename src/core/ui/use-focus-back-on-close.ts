'use client'

import { useEffect, useRef } from 'react'

// Radix gives focus back only once a dialog's exit animation ends (200ms dialog, 500ms drawer).
// Until then focus sat in the closing dialog, so a quick Tab or Escape acted on something that
// was going (WCAG 2.4.3). This sends it to what `target` returns as soon as `open` turns false:
// the effect runs after the dialog's own (children first), so its focus trap is already released.
// The dialog's onCloseAutoFocus still runs at the end and decides where focus finally lands, with
// refocus() below.
export function useFocusBackOnClose(open: boolean, target: () => HTMLElement | null | undefined) {
  const wasOpen = useRef(open)
  const latest = useRef(target)
  useEffect(() => {
    latest.current = target
  })
  useEffect(() => {
    const closing = wasOpen.current && !open
    wasOpen.current = open
    if (!closing) return
    const element = latest.current()
    if (element?.isConnected) element.focus({ preventScroll: true })
  }, [open])
}

// For onCloseAutoFocus, once the dialog has gone. The early return above landed while the page was
// still aria-hidden behind the modal, so a screen reader may not have said where focus went: a
// control that already has focus takes it again, which announces it now the page is exposed.
export function refocus(element: HTMLElement) {
  if (element === document.activeElement) element.blur()
  element.focus({ preventScroll: true })
}
