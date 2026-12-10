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
      // A drag compare card is tapped on its photo: its own button stands for it.
      const control = target.closest('button') ?? target.closest('[data-card]')?.querySelector<HTMLElement>('button[aria-haspopup]')
      if (control) opener.current = control
    },
    // null when something else has taken focus meanwhile (a dialog opened as this one closed).
    returnFocus: () => (document.activeElement === document.body ? opener.current : null),
  }
}
