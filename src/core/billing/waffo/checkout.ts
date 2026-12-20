import 'server-only'

import { randomUUID } from 'node:crypto'

import { z } from 'zod'

import { trackCheckoutStart } from '../../analytics/funnel'
import type { ProductId, SiteProduct } from '../../config'
import type { MembershipProductId } from '../../waffo-env'
import { AppError } from '../../errors'
import { localizePath } from '../../i18n/paths'
import { channelPrice, lockAttempt, finishWaffo, type Attempt } from '../catalog-attempt'
import type { RpcClient } from '../rpc'
import { quoteMetadata, type CheckoutPrice } from '../checkout-price'
import { CHECKOUT_RETURN, successPath, type CheckoutBody } from '../stripe/checkout'
import { overWechatLimit } from '../wechat-limit'
import { wechatMetadata } from '../wechat-browser'
import { createWithPrefill, withoutPrefill } from './prefill'
import { isWaffoRejection, WaffoHttpError, type WaffoApi, type WaffoBillingDetail, type WaffoSessionRequest } from './client'
import type { SelectedCode } from '../buyer-quote'
import { applyWaffoDiscount, releaseWaffoDiscount, type WaffoDiscountDeps } from './checkout-discount'
import { resetWaffoCouponCache } from './coupons'
import type { Discount } from '../stripe/checkout-discount'

// Waffo hosted checkout for one product (ARCHITECTURE §6.3, T50). A membership paid by card is a
// Waffo subscription product that renews every month or year (cards, Apple Pay and Google Pay on the page); paid by
// Alipay it buys one period (+30 / +365 days, same credits) as a one-time product; a pack is
// always one-time. WeChat Pay appears on one-time pages only, where the store offers it
// (WAFFO_WECHAT_PAY); a price over its CN¥1,000 cap leaves it out (wechat-limit.ts).
// The webhook trusts nothing from the browser: it reads user and product from the order
// metadata set here with the API key (Waffo ignores metadata from public, slug-auth sessions).

// Short, as Graylum measured it: the price stays locked for the session's whole life.
export const WAFFO_SESSION_TTL_SECONDS = 30 * 60

export type WaffoCheckoutDeps = {
  waffo: Pick<WaffoApi, 'createCheckoutSession'>
  products: readonly SiteProduct[]
  productIds: Record<ProductId, string>
  subscriptionProductIds: Record<MembershipProductId, string>
  // The buyer's origin (core/request-origin: appOrigin, or an allow-listed test-site alias). Waffo needs an absolute https URL.
  origin: string
  returnToHosts: readonly string[]
  trackStart?: typeof trackCheckoutStart
  newOrderRef?: () => string
  // WAFFO_WECHAT_PAY: the store offers WeChat Pay on one-time pages.
  wechatPay?: boolean
  // Campaign codes (checkout-discount.ts); without it a quote that uses a code is refused.
  discount?: Omit<WaffoDiscountDeps, 'products'>
}

const sessionSchema = z.object({
  sessionId: z.string().startsWith('cs_'),
  checkoutUrl: z.url({ protocol: /^https$/ }),
  expiresAt: z.string(),
})

// Only Waffo's own hosts: never redirect the buyer to a URL we did not expect.
function checkoutUrl(data: unknown): string {
  const parsed = sessionSchema.safeParse(data)
  const url = parsed.success ? new URL(parsed.data.checkoutUrl) : null
  if (!url || !(url.hostname === 'waffo.ai' || url.hostname.endsWith('.waffo.ai'))) {
    throw new AppError('INTERNAL', 'Waffo returned an unexpected checkout session')
  }
  return url.toString()
}

// A membership paid by card renews (T50); everything else is one payment.
export function isRecurring(product: SiteProduct, method: CheckoutBody['method']): product is SiteProduct & { id: MembershipProductId } {
  return product.tier !== 'pack' && method === 'card'
}

// Which methods the hosted page shows, by an allow-list only (Waffo takes include or exclude,
// never both). The paywall's card row is cards plus Apple Pay and Google Pay, for a subscription
// (it renews) and a pack (one payment) alike: Waffo allows the card wallets on USD subscriptions,
// and they are card payments at the same rate (payment-facts.ts records them as card). Its wallet
// row is Alipay, plus WeChat Pay while the store offers it (WAFFO_WECHAT_PAY) and the price is
// under the cap (wechat-limit.ts); those two are one-time only on Waffo, so a wallet row never
// starts a subscription (isRecurring). The card row's wording names the card wallets (paywall/copy.ts).
export function waffoMethods(method: CheckoutBody['method'], wechat: boolean, wechatOnly = false): readonly string[] {
  if (method !== 'alipay') return ['card', 'applepay', 'googlepay']
  if (wechat && wechatOnly) return ['wechat']
  return wechat ? ['alipay', 'wechat'] : ['alipay']
}

export function waffoSessionRequest(
  deps: Pick<WaffoCheckoutDeps, 'productIds' | 'subscriptionProductIds' | 'origin' | 'returnToHosts' | 'wechatPay'>,
  input: { userId: string; product: SiteProduct; body: CheckoutBody; orderRef: string; quote?: CheckoutPrice; billing?: WaffoBillingDetail; buyerEmail?: string; inWechat?: boolean },
): WaffoSessionRequest {
  const { product, body } = input
  const recurring = isRecurring(product, body.method)
  const cents = input.quote ? input.quote.cents : Math.round(product.priceUsd * 100)
  return {
    productId: recurring ? deps.subscriptionProductIds[product.id as MembershipProductId] : deps.productIds[product.id],
    currency: 'USD',
    // The session carries the server-side catalog quote (§6.2), so a Waffo
    // product priced differently in the dashboard cannot charge another amount. Tax is added
    // on top at checkout, as with Stripe Managed Payments.
    priceSnapshot: { amount: (input.quote ? input.quote.cents / 100 : product.priceUsd).toFixed(2), taxIncluded: false, taxCategory: 'saas' },
    // Back to the return page in the language the buyer checked out in.
    successUrl: `${deps.origin}${localizePath(successPath(CHECKOUT_RETURN.waffo(product.id), body.return_to, deps.returnToHosts), body.locale)}`,
    expiresInSeconds: WAFFO_SESSION_TTL_SECONDS,
    metadata: { user_id: input.userId, product_id: product.id, method: body.method, locale: body.locale, ...quoteMetadata(input.quote), ...wechatMetadata(input.inWechat) },
    orderMerchantExternalId: input.quote ? `v2_${input.orderRef}` : input.orderRef,
    language: body.locale === 'zh' ? 'zh-Hans' : 'en',
    includePaymentMethods: waffoMethods(body.method, deps.wechatPay === true && !overWechatLimit(cents), body.wallet === 'wechat_pay'),
    ...sessionOptions(Boolean(input.quote), recurring, input),
  }
}

function sessionOptions(quoted: boolean, recurring: boolean, { billing, buyerEmail }: { billing?: WaffoBillingDetail; buyerEmail?: string }): Partial<WaffoSessionRequest> {
  return {
    // The default can expose merchant dashboard codes; v2 offers exactly the quoted pack/plan.
    ...(quoted && { allowPromotionCodes: false }),
    ...(quoted && recurring ? { withTrial: false } : {}),
    // 开票信息: only for the current owner of an org with a saved profile (billing-detail.ts).
    ...(billing && { billingDetail: billing }),
    // The account email, else the contact email saved from an earlier payment (contact-email.ts).
    ...(buyerEmail && { buyerEmail }),
  }
}

type BoundCheckout = { attempt: Attempt; db: RpcClient; store: { storeId: string; mode: string } }

export async function createWaffoCheckout(
  deps: WaffoCheckoutDeps,
  input: { userId: string; body: CheckoutBody; quote?: CheckoutPrice; selectedCode?: SelectedCode | null; bound?: BoundCheckout; billing?: WaffoBillingDetail; buyerEmail?: string; inWechat?: boolean },
): Promise<{ url: string }> {
  const product = deps.products.find((p) => p.id === input.body.product_id)
  if (!product || product.priceUsd <= 0) throw new AppError('NOT_FOUND', 'Unknown product')
  const orderRef = input.bound?.attempt.token ?? (deps.newOrderRef ?? randomUUID)()
  const request = waffoSessionRequest(deps, {
    userId: input.userId,
    product,
    body: input.body,
    quote: input.quote,
    orderRef,
    billing: input.billing,
    buyerEmail: input.buyerEmail,
    inWechat: input.inWechat,
  })
  const recurring = isRecurring(product, input.body.method)
  const discount = await discountFor(deps, input, { product, recurring, token: orderRef }, request)
  const url = input.bound ? await openBound(deps.waffo, input.userId, input.bound, request, recurring, discount)
    : await openUnbound(deps, input.userId, request, discount)
  ;(deps.trackStart ?? trackCheckoutStart)(input.userId, {
    product_id: product.id,
    tier: product.tier,
    interval: product.interval,
    form: isRecurring(product, input.body.method) ? 'subscription' : 'one_time',
    channel: 'waffo',
    method: input.body.method,
    ...(discount && { code: discount.code, discount_percent: discount.percent }),
    in_wechat: input.inWechat === true,
  }, input.body.locale, orderRef)
  return { url }
}

type DiscountInput = { userId: string; body: CheckoutBody; quote?: CheckoutPrice; selectedCode?: SelectedCode | null }

function discountFor(deps: WaffoCheckoutDeps, input: DiscountInput, order: { product: SiteProduct; recurring: boolean; token: string }, request: WaffoSessionRequest): Promise<Discount | null> | null {
  const selected = input.selectedCode
  if (!selected) return null
  if (!deps.discount || !input.quote) throw new AppError('CODE_CHECKOUT_OFFER_CHANGED', 'Discount is unavailable on this payment channel')
  return applyWaffoDiscount({ ...deps.discount, products: deps.products }, {
    userId: input.userId, body: input.body, token: order.token, product: order.product, recurring: order.recurring,
    selected, listCents: input.quote.cents,
  }, request)
}

// Only Waffo's validation answers prove no session exists; then the code is free again. A 409 is
// Waffo refusing the coupon itself (deactivated in the dashboard, say): look it up afresh next time.
async function openUnbound(deps: WaffoCheckoutDeps, user: string, request: WaffoSessionRequest, discount: Discount | null) {
  try {
    return checkoutUrl(await createWithPrefill(deps.waffo, request, request))
  } catch (error) {
    if (discount && deps.discount && refusedSession(error)) await releaseWaffoDiscount(deps.discount.codes, user, discount.token)
    throw error
  }
}

// True when Waffo answered that it created no session; forgets our coupon ids on a 409.
function refusedSession(error: unknown): boolean {
  const refusedCoupon = error instanceof WaffoHttpError && error.httpStatus === 409
  if (refusedCoupon) resetWaffoCouponCache()
  return isWaffoRejection(error) || refusedCoupon
}

// Refusals that save no attempt release the code, as on Stripe (stripe/catalog-checkout.ts).
const UNSAVED = ['CODE_CHECKOUT_OFFER_CHANGED', 'CODE_CHECKOUT_FLOOR', 'DOWNGRADE_NOT_ALLOWED']

// A wallet row narrowed to WeChat Pay alone (waffoMethods' wechatOnly) is a WeChat Pay checkout,
// although the body still says 'alipay'; any other row keeps the method the buyer picked.
export function startedMethod(method: CheckoutBody['method'], offered: readonly string[] = []): string {
  return method === 'alipay' && offered.length === 1 && offered[0] === 'wechat' ? 'wechat_pay' : method
}

async function openBound(waffo: WaffoCheckoutDeps['waffo'], user: string, bound: BoundCheckout, request: WaffoSessionRequest, recurring: boolean, discount: Discount | null) {
  const { db, attempt, store } = bound
  const key = recurring ? 'subscription' : 'one_time'
  request.productId = await channelPrice(db, attempt, 'waffo', key, recurring, store) ?? request.productId
  Object.assign(request.metadata, {
    catalog_attempt: attempt.token, catalog_price: request.productId, catalog_revision: String(attempt.revision),
  })
  // The email and company title are not saved with the attempt: they are added when the session is
  // created (prefill.ts), so one Waffo refuses can be dropped without touching the saved terms.
  const params = withoutPrefill(request)
  const method = startedMethod(attempt.body.method, request.includePaymentMethods)
  const saved = await lockAttempt(db, user, attempt, { channel: 'waffo', key, price: request.productId, recurring, params, store, method })
    .catch(async (error: unknown) => {
      if (discount && error instanceof AppError && UNSAVED.includes(error.code)) await releaseWaffoDiscount(db, user, attempt.token)
      throw error
    })
  const prefill = { billingDetail: request.billingDetail, buyerEmail: request.buyerEmail }
  try {
    return (await finishWaffo(db, waffo, user, attempt.token, saved, prefill)).url
  } catch (error) {
    if (discount && refusedSession(error)) await releaseWaffoDiscount(db, user, attempt.token)
    throw error
  }
}
