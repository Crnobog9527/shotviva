import type { Locale } from '../../i18n/locales'
import { localizePath, splitLocale } from '../../i18n/paths'
import { sanitizeNext } from '../redirect-target'

// The WeChat sign-in hand-off (ARCHITECTURE §7「微信交接登录」): a signed-in buyer in WeChat's
// browser takes the buy link to the phone's own browser with a one-time reference on it, and signs in
// there with the account's own number (shown masked) and an SMS code. Pure and browser-safe.
//
// The reference rides in the URL fragment (#h=…), which browsers never send to a server: not in
// the request line (so no request log, CDN or function log sees it) and never in a Referer. PostHog,
// PVUV and Sentry already drop every fragment (posthog-config scrubUrl, pvuv-scrub, sentry-scrub),
// and the logger redacts the svh_ shape anywhere. The page that reads it removes it from the
// address at once (billing/paywall/handoff-landing.ts, ui/use-handoff-fragment.ts).

export const HANDOFF_PARAM = 'h'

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
