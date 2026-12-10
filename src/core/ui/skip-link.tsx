// The first Tab stop of every page (WCAG 2.4.1): hidden until it has focus, it moves to the
// page's <main id={MAIN_ID}>. The <main> takes no tabindex: browsers carry on tabbing from the
// anchor, and a focusable <main> would take the focus of every click inside it (Safari).
export const MAIN_ID = 'main'

export function SkipLink({ label }: { label: string }) {
  return (
    <a href={`#${MAIN_ID}`} className="skip-link">
      {label}
    </a>
  )
}
