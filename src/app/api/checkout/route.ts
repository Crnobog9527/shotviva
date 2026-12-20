import type { NextRequest } from 'next/server'

import { bindReferral } from '@/core/affiliate/referral'
import { notifyOwner } from '@/core/alerts'
import { errorResponse, jsonResponse } from '@/core/api-response'
import { assertSameOrigin, clientIp, createAdminSupabase, requireApiBuyer } from '@/core/auth'
import {
  assertOffered,
  checkoutBodySchema,
  checkoutToken,
  createCheckout,
  managedPaymentsEnabled,
  wechatPayEnabled,
  stripeClient,
  termsConsentEnabled,
  type CheckoutBody,
  type CheckoutClient,
} from '@/core/billing/stripe'
import { catalogReadErrorCode, listedProducts, readProductCatalog } from '@/core/billing/product-catalog'
import type { SiteProduct } from '@/core/config'
import { readActivePricing } from '@/core/billing/active-pricing'
import { assertPricingVersions, buyerQuote, type BuyerQuote } from '@/core/billing/buyer-quote'
import { configuredPricing } from '@/core/billing/checkout-price'
import { assertCanBuy } from '@/core/billing/subscription'
import { assertNotOrgMember } from '@/core/billing/org-member-guard'
import { buyerPrefill, createWaffoCheckout, paymentChannel, waffoClient, waffoConfig, waffoCouponClient, waffoWechatPayEnabled } from '@/core/billing/waffo'
import { AppError } from '@/core/errors'
import { isWechatBrowser } from '@/core/billing/wechat-browser'
import { requestOrigin } from '@/core/request-origin'
import { site } from '@/site/site.config'
import { assertRevision, type Attempt } from '@/core/billing/catalog-attempt'
import { assertSeedPreview, checkoutResponse, findRetry } from './pinned'
import { qaCustomerFor } from './qa-clock'

// One authenticated purchase path for both channels. A new order always reads the database.
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const user = await requireApiBuyer()
    const body = await parseBody(request)
    // Only what the buyer's page listed: 中国银行卡 needs a zh locale and the Stripe channel (T64).
    const channel = paymentChannel()
    assertOffered(body, channel)
    // Upgrades only: the same or a lower plan while a membership runs answers 409. An upgrade is
    // an ordinary checkout at full price; the payment webhook cancels the old subscription.
    const admin = createAdminSupabase()
    // Before a retry can hand back an open session: active org members never buy for themselves.
    await assertNotOrgMember(admin, user.id)
    const version = configuredPricing(site.billing)
    const {id,response: retry,legacyPreview} = await findRetry(request,user,body,channel)
    if (retry) return retry
    const { products, product, revision } = await offeredProduct(admin, version, body)
    if (legacyPreview) assertSeedPreview(products)
    await assertCanBuy(admin, user.id, product)
    assertPricingVersions(version, await readActivePricing(admin), body.pricing_version)
    const quote = version && await buyerQuote(admin, user.id, product, body, channel)
    await bindReferral(user.id, request.cookies.get('sv_ref')?.value, 'first_checkout')
    const attempt = quote && !legacyPreview ? {...id,revision,body:body,quote} : undefined
    // Only an analytics flag (checkout_start.in_wechat): nothing about the purchase depends on it.
    const inWechat = isWechatBrowser(request.headers.get('user-agent'))
    if (channel === 'waffo') return jsonResponse(await startWaffo(requestOrigin(request), products, user, body, quote, attempt, inWechat))
    return await stripeResponse(request, products, user, body, quote, attempt, inWechat)
  } catch (error) {
    return errorResponse(error, 'checkout')
  }
}

async function parseBody(request: NextRequest) {
  const result = checkoutBodySchema.safeParse(await request.json().catch(() => null))
  if (!result.success) throw new AppError('INVALID_INPUT', 'product_id and method are required')
  return result.data
}

type Buyer = { id: string; email: string | null }

async function stripeResponse(request: NextRequest, products: SiteProduct[], user: Buyer, body: CheckoutBody, quote?: BuyerQuote, attempt?: Attempt, inWechat = false) {
  const client = { ip: clientIp(request.headers), userAgent: request.headers.get('user-agent') }
  const token = attempt?.token ?? checkoutToken(user.id, body, request.headers.get('idempotency-key'), products, quote)
  return checkoutResponse(await startStripe(requestOrigin(request), products, user, body, client, token, quote, attempt, inWechat))
}

async function offeredProduct(admin: ReturnType<typeof createAdminSupabase>, version: ReturnType<typeof configuredPricing>, body: CheckoutBody) {
  const rows = await readProductCatalog(admin, version).catch((error: unknown) => {
    notifyOwner({ kind: 'checkout_catalog_failed', code: catalogReadErrorCode(error) })
    throw error
  })
  const products = listedProducts(rows)
  const product = products.find(p => p.id === body.product_id)
  if (!product || !product.revision) throw new AppError('NOT_FOUND', 'Unknown product')
  if (version) assertRevision(product, product.revision, body)
  return { products, product, revision: product.revision }
}

// Success and cancel pages return to the host the buyer is signed in on (core/request-origin).
const returnToHosts = site.partners.graylum.returnToHosts

function startStripe(origin: string, products: SiteProduct[], user: Buyer, body: CheckoutBody, client: CheckoutClient, token: string, quote?: BuyerQuote, attempt?: Attempt, inWechat = false) {
  const deps = { origin, returnToHosts, products, stripe: stripeClient(), codes: createAdminSupabase(), managedPayments: managedPaymentsEnabled(), wechatPay: wechatPayEnabled(), termsConsent: termsConsentEnabled(), qaCustomer: qaCustomerFor(user) }
  return createCheckout(deps, { attempt, userId: user.id, body, client, token, quote: quote?.price, selectedCode: quote?.selectedCode, inWechat })
}

// Waffo's page is pre-filled (prefill.ts): the buyer's email and, for an org's primary admin, the
// org's 开票信息 on the invoice. Stripe gets neither from here.
async function startWaffo(origin: string, products: SiteProduct[], user: Buyer, body: CheckoutBody, quote?: BuyerQuote, attempt?: Attempt, inWechat = false) {
  // A code needs the v2 quote: it carries the price and percent the Waffo coupon is checked against.
  if (body.expected_code && !quote) throw new AppError('CODE_CHECKOUT_OFFER_CHANGED', 'Discount is unavailable on this payment channel')
  const config = waffoConfig()
  const db = createAdminSupabase()
  const deps = { origin, returnToHosts, products, waffo: waffoClient(), productIds: config.productIds, subscriptionProductIds: config.subscriptionProductIds, wechatPay: waffoWechatPayEnabled(),
    discount: { codes: db, coupons: waffoCouponClient(), store: { storeId: config.storeId, merchantId: config.merchantId } } }
  const { billingDetail: billing, buyerEmail } = await buyerPrefill(db, user)
  return createWaffoCheckout(deps, { bound:attempt ? {attempt,db,store:config} : undefined, userId: user.id, body, quote: quote?.price, selectedCode: quote?.selectedCode, billing, buyerEmail, inWechat })
}
