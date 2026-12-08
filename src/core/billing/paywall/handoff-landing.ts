// The pricing page opened from a WeChat sign-in hand-off link (#h=…, core/auth/handoff/link.ts) in
// the phone's own browser. The reference leaves the address at once. Without a session here the
// visitor goes to the hand-off sign-in, which comes back to this same address (plan, language,
// ref) once the SMS code checks out; with one, the page goes on as a plain buy link.

import { handoffFromHash, withHandoff } from "../../auth/handoff/link"
import { hasSessionCookie } from "../../auth/session-hint"
import type { Locale } from "../../i18n/locales"
import { localizePath } from "../../i18n/paths"

// true when it is leaving for the sign-in (the caller then opens nothing).
export function landHandoff(locale: Locale): boolean {
  const token = handoffFromHash(window.location.hash)
  if (!token) return false
  const here = `${window.location.pathname}${window.location.search}`
  window.history.replaceState(window.history.state, "", here)
  if (hasSessionCookie(document.cookie)) return false
  window.location.replace(withHandoff(localizePath(`/login?next=${encodeURIComponent(here)}`, locale), token))
  return true
}
