// The page a move inside the site leaves (nav-timing.ts `from`), read when Next reports the move.
// For a click (push / replace) the address has not changed yet, so it is the address, which also
// corrects a remembered path gone stale (a landing nobody watched: a hidden tab, page code calling
// history.replaceState). For back / forward (traverse) the address has already changed, so it is
// the path the last move landed on, as remembered (the address before anything was remembered).
export function pageLeft(navigationType: string, address: string, remembered: string | null): { from: string; remember: string } {
  const from = navigationType === 'traverse' ? (remembered ?? address) : address
  return { from, remember: from }
}
