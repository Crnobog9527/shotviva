import { NextResponse, type NextRequest } from 'next/server'

import { splitLocale } from '../../i18n/paths'
import { HANDOFF_QUERY, withHandoff } from './link'

// The pricing page opened with ?handoff=svh_… (the link out of WeChat, link.ts): answered here,
// before any page, cookie or analytics, with a redirect to the same address with the reference
// moved to the fragment, where the page reads it (billing/paywall/handoff-landing.ts). A malformed
// value is simply dropped. Not cached, and the redirect sends no Referer.
export function captureHandoffLink(request: NextRequest): NextResponse | null {
  const url = request.nextUrl
  if (request.method !== 'GET' || !url.searchParams.has(HANDOFF_QUERY)) return null
  if (splitLocale(url.pathname).path !== '/pricing') return null
  const token = url.searchParams.get(HANDOFF_QUERY)
  const clean = url.clone()
  clean.searchParams.delete(HANDOFF_QUERY)
  clean.hash = ''
  const response = NextResponse.redirect(withHandoff(clean.toString(), token), 307)
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}
