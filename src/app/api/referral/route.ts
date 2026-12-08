import type { NextRequest } from 'next/server'

import { referralSlug } from '@/core/affiliate/referral'
import { jsonResponse } from '@/core/api-response'

// Public on purpose (AGENTS §6): it answers only with the partner slug of the caller's own sv_ref
// cookie (null without a current one), the same word that stood in the partner's link. The cookie
// is HttpOnly, and the paywall inside WeChat's browser needs the slug to put on the link the buyer
// opens in their own browser (core/billing/paywall/buy-link). No database, no session.
export function GET(request: NextRequest) {
  return jsonResponse({ ref: referralSlug(request.cookies.get('sv_ref')?.value) })
}
