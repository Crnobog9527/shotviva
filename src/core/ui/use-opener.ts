import { useRef, type MouseEvent } from 'react'

// Which control opened a dialog that has no Dialog trigger: closing one would otherwise drop
// focus on <body> (WCAG 2.4.3). The click's own target is read, since iOS does not focus a button
// on a tap (the same reason the home picker is handed its opener, #1116).
export function useOpener() {
  const opener = useRef<HTMLElement | null>(null)
  return {
    // onClickCapture on the element around the controls.
    remember(event: MouseEvent<HTMLElement>) {
      const target = event.target as Element
      // A portalled dialog's clicks bubble here through React, not through the DOM.
      if (!event.currentTarget.contains(target)) return
      // Only controls that say they open something (aria-haspopup): a chip or a heart must not be
      // where a dialog opened by its address (?poster=) sends focus. A drag compare card is
      // tapped on its photo, so its own button stands for it.
      const hit = target.closest<HTMLElement>('button, [data-card]')
      const control = hit?.tagName === 'BUTTON' ? hit : hit?.querySelector<HTMLElement>('button[aria-haspopup]')
      if (control?.hasAttribute('aria-haspopup')) opener.current = control
    },
    // null when something else has taken focus meanwhile (a dialog opened as this one closed).
    // Focus still inside a dialog that is closing (its exit animation) has not gone anywhere else.
    returnFocus: () => {
      const active = document.activeElement
      const free = active === document.body || active?.closest('[role="dialog"][data-state="closed"]')
      return free ? opener.current : null
    },
  }
}
