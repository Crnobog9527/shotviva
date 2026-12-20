import 'server-only'

import type { CatalogInput } from '../../codes/admin'
import { discountedPriceCents } from '../../codes/discount'
import type { SiteProduct } from '../../config'
import { AppError } from '../../errors'
import type { RpcClient } from '../rpc'
import type { SelectedCode } from '../buyer-quote'
import { releaseDiscount, reserveDiscount, type Discount } from '../stripe/checkout-discount'
import type { CheckoutBody } from '../stripe/checkout'
import type { WaffoCouponApi, WaffoSessionRequest } from './client'
import { discountedPeriods, ensureWaffoCoupon, waffoCouponTerms } from './coupons'

// A campaign code on a Waffo checkout (ARCHITECTURE §6.4). The same reservation as on Stripe
// (stripe/checkout-discount.ts) holds the code for this one attempt, so another tab cannot spend
// it at the same time; the session then carries our Waffo coupon and the code's attribution in its
// metadata, which the webhook reads back (fulfil.ts). Waffo has no call that closes a session, so
// the hold lasts until it expires: the session is given a few seconds less than the hold.

export type WaffoDiscountDeps = {
  codes: RpcClient
  coupons: WaffoCouponApi
  store: { storeId: string; merchantId: string }
  products: readonly CatalogInput[]
}

type Input = { userId: string; body: CheckoutBody; token: string; product: SiteProduct; recurring: boolean; selected: SelectedCode; listCents: number }

const SESSION_MARGIN_SECONDS = 15

export async function applyWaffoDiscount(deps: WaffoDiscountDeps, input: Input, request: WaffoSessionRequest): Promise<Discount> {
  const claim = await reserveDiscount(deps.codes, input.userId, input.body, input.token, deps.products, input.selected)
  if (!claim) throw new AppError('CODE_CHECKOUT_OFFER_CHANGED', 'Discount is unavailable')
  try {
    if (!claim.duration) throw new AppError('INTERNAL', 'Discount terms are missing')
    const terms = waffoCouponTerms({ percent: claim.percent, duration: claim.duration, months: claim.months ?? null }, input.product, input.recurring)
    const couponId = await ensureWaffoCoupon(deps.coupons, deps.store, claim.code_id, terms)
    delete request.allowPromotionCodes
    request.couponId = couponId
    Object.assign(request.metadata, {
      code_id: claim.code_id,
      code: claim.code,
      discount_percent: String(claim.percent),
      discount_periods: discountedPeriods(terms),
      // What Waffo will take before tax for a discounted period: its own rounding (codes/discount.ts).
      quoted_net_cents: String(discountedPriceCents(input.listCents, claim.percent, 'floor')),
      checkout_token: claim.token,
      // When the hold ends (unix seconds). A saved attempt can be sent later, so the session's
      // relative lifetime is worked out from this just before each send (capDiscountSession).
      discount_hold_until: String(claim.expiresAt),
    })
    request.expiresInSeconds = capDiscountSession(request).expiresInSeconds
    return claim
  } catch (error) {
    // A prepared claim may belong to a session a concurrent retry already opened.
    if (!claim.prepared) await releaseDiscount(deps.codes, input.userId, input.token)
    throw error
  }
}

// Waffo's shortest recommended session life; a hold with less left is treated as expired.
const MIN_SESSION_SECONDS = 60

// A discounted session must close before the code's hold does, or a second checkout could take
// the same code while the first is still payable. Waffo only takes a relative lifetime.
export function capDiscountSession(request: WaffoSessionRequest, now = Math.floor(Date.now() / 1000)): WaffoSessionRequest {
  if (!request.couponId) return request
  const hold = Number(request.metadata.discount_hold_until)
  if (!Number.isSafeInteger(hold)) throw new AppError('INTERNAL', 'Discounted Waffo session without its hold')
  const seconds = Math.min(request.expiresInSeconds, hold - now - SESSION_MARGIN_SECONDS)
  if (seconds < MIN_SESSION_SECONDS) throw new AppError('CONFLICT', 'This checkout attempt has expired')
  return { ...request, expiresInSeconds: seconds }
}

export const releaseWaffoDiscount = (codes: RpcClient, userId: string, token: string) => releaseDiscount(codes, userId, token)
