import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { logger } from '../../logger'
import { buyerBillingDetail } from './billing-detail'
import { capDiscountSession } from './checkout-discount'
import { buyerPrefillEmail } from './contact-email'
import { isWaffoRejection, type WaffoApi, type WaffoBillingDetail, type WaffoSessionRequest } from './client'

// What create-session may add to pre-fill Waffo's page: the buyer's email (contact-email.ts) and an
// org owner's company title (billing-detail.ts). Neither is ever needed to pay, so neither may stop
// a purchase: on a 400 or 422 (Waffo created no session, so another create cannot leave two payable
// sessions) the pre-fill is dropped and the request sent again, the email first so a company title
// survives a refused email. Any other failure is thrown as before. Both are added here, at send
// time, and never stored in a bound checkout's saved params. The email stays editable on Waffo's
// page: its one-page checkout locks a pre-filled one by default.

export type WaffoPrefill = { billingDetail?: WaffoBillingDetail; buyerEmail?: string }

// Both reads fail soft: a checkout never waits on either succeeding.
export async function buyerPrefill(db: SupabaseClient, user: { id: string; email: string | null }): Promise<WaffoPrefill> {
  const [billingDetail, buyerEmail] = await Promise.all([buyerBillingDetail(db, user.id), buyerPrefillEmail(db, user)])
  return { billingDetail, buyerEmail }
}

export function withoutPrefill(request: WaffoSessionRequest): WaffoSessionRequest {
  const plain = { ...request }
  delete plain.billingDetail
  delete plain.buyerEmail
  delete plain.lockBuyerEmail
  return plain
}

type Extra = Pick<WaffoSessionRequest, 'billingDetail' | 'buyerEmail' | 'lockBuyerEmail'>

// The pre-fills to try, richest first; the last is always none.
function attempts({ billingDetail, buyerEmail }: WaffoPrefill): Extra[] {
  const title = billingDetail && { billingDetail }
  if (!buyerEmail) return title ? [title, {}] : [{}]
  return [{ ...title, buyerEmail, lockBuyerEmail: false }, ...(title ? [title] : []), {}]
}

type Waffo = Pick<WaffoApi, 'createCheckoutSession'>

async function send(waffo: Waffo, plain: WaffoSessionRequest, [extra, ...less]: Extra[]): Promise<unknown> {
  try {
    // Each send, a fallback after a slow refusal too, is sized to what is left of a code's hold.
    return await waffo.createCheckoutSession(capDiscountSession({ ...plain, ...extra }))
  } catch (error) {
    if (!less.length || !isWaffoRejection(error)) throw error
    // Status and which fields were sent; never their values.
    logger.error('waffo refused the pre-fill; retrying with less', { status: (error as { httpStatus: number }).httpStatus, sent: Object.keys(extra ?? {}) })
    return send(waffo, plain, less)
  }
}

export function createWithPrefill(waffo: Waffo, request: WaffoSessionRequest, prefill: WaffoPrefill = {}): Promise<unknown> {
  return send(waffo, withoutPrefill(request), attempts(prefill))
}
