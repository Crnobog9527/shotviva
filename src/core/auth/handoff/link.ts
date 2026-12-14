import type { Locale } from '../../i18n/locales'
import { localizePath, splitLocale } from '../../i18n/paths'
import { sanitizeNext } from '../redirect-target'

// The WeChat sign-in hand-off (ARCHITECTURE §7「微信交接登录」): a signed-in buyer in WeChat's
// browser takes the buy link to the phone's own browser with a one-time reference on it, and signs in
// there with the account's own number (shown masked) and an SMS code. Pure and browser-safe.
//
// The link that leaves WeChat carries the reference as ?handoff=, because WeChat's 「在浏览器打开」
// drops the fragment (Owner's real-phone check on Android, 2026-12-09: the query arrived, #h= did
// not). The proxy answers such an address at once with a no-store redirect to the same page with the
// reference moved to the fragment (#h=…, proxy-link.ts), so no page, script or analytics call on
// the other browser sees it in a query; only that one request line does (the redirect itself sends
// no Referer). In WeChat, while the guide holds that link in the address bar, the page sends its
// origin only as Referer (billing/paywall/quiet-referrer.ts). Fragments are never sent to a server. PostHog drops the fragment and the `handoff` parameter, A7s's privacy script (url-privacy standard) keeps campaign tags only,
// Sentry keeps paths only, and the logger redacts the svh_ shape anywhere. The page that reads the
// fragment removes it from the address at once (billing/paywall/handoff-landing.ts,
// ui/use-handoff-fragment.ts).

export const HANDOFF_PARAM = 'h'
// On the link copied or opened from WeChat (see above).
export const HANDOFF_QUERY = 'handoff'

// svh_ + 32 random bytes in hex.
const TOKEN = /^svh_[0-9a-f]{64}$/

export function isHandoffToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN.test(value)
}

// `link` with the reference as its fragment (replacing any fragment it had); unchanged without one.
export function withHandoff(link: string, token: string | null | undefined): string {
  if (!isHandoffToken(token)) return link
  return `${link.split('#')[0]}#${HANDOFF_PARAM}=${token}`
}

// `link` (absolute) with the reference as ?handoff=, for the trip out of WeChat; any fragment goes.
// Unchanged without a well-formed reference.
export function withHandoffQuery(link: string, token: string | null | undefined): string {
  if (!isHandoffToken(token)) return link
  const url = new URL(link)
  url.hash = ''
  url.searchParams.set(HANDOFF_QUERY, token)
  return url.toString()
}

// The reference in a location.hash (`#h=svh_…`), or null.
export function handoffFromHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get(HANDOFF_PARAM)
  return isHandoffToken(value) ? value : null
}

// Only paid checkout is handed off (Owner 2026-12-08): after sign-in the buyer goes back to the
// pricing page with its query (buy, ref, from, return_to) and never anywhere else.
export function handoffNext(value: string | null | undefined, locale: Locale): string {
  const next = sanitizeNext(value)
  const pathname = next.split('?')[0] ?? ''
  return splitLocale(pathname).path === '/pricing' ? next : localizePath('/pricing', locale)
}
