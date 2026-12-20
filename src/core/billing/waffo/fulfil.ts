import 'server-only'

import { z } from 'zod'

import { notifyOwner } from '../../alerts'
import { trackPurchase } from '../../analytics/funnel'
import type { ProductId, SiteProduct } from '../../config'
import { AppError } from '../../errors'
import { catalogReceipt, hasCatalogReceipt } from '../catalog-receipt'
import { readQuote } from '../read-quote'
import { creditChangeSchema, type CreditChange } from '../credits'
import type { ApplyPaymentCodes } from '../payment-code-effects'
import type { CancelOthers, CancelRefunded } from '../subscription/cancel-others'
import type { RefuseEnded } from '../subscription/ended-order'
import { recordWaffoFees } from '../fees/waffo'
import { callRpc, type RpcClient } from '../rpc'
import { recordBuyerContactEmail } from './contact-email'
import { discountCents, orderDiscount, paymentFacts, readWaffoOrder, type WaffoOrder, type WaffoPaymentFacts } from './payment-facts'
import { settleQuotedRenewal } from './renewal'
import { isoOf } from './subscription-sync'

// A verified order.completed or subscription.payment_succeeded becomes exactly one
// settle_waffo_order (0200, 0360): apply_purchase keyed by Waffo's event id (the payment id,
// `PAY_…`) plus the payments row (T10, channel 'waffo', one row per charge), in
// one transaction, so every redelivery grants once and records once. The same apply_purchase as
// every Stripe purchase: the credit logic is not forked. The ledger key `purchase:PAY_…` is what
// admin_revenue_stats reads as the Waffo channel.

export type WaffoFulfilDeps = {
  // Service-role client: settle_waffo_order is not callable by the client roles.
  db: RpcClient
  products: readonly SiteProduct[]
  applyCodes: ApplyPaymentCodes
  trackBuy?: typeof trackPurchase
  // The upgrade step (T66, same as Stripe's): cancel the buyer's other renewing subscriptions.
  cancelOthers?: CancelOthers
  // T71: a refunded membership's own card subscription is cancelled. Wired by the webhook route.
  cancelRefunded?: CancelRefunded
  // T66: a charge on an order an upgrade already ended is refused (no credits, alert).
  refuseEnded?: RefuseEnded
}

// 'ended': a charge on an order an upgrade ended (T66); nothing granted, the Owner is alerted.
export type WaffoFulfilOutcome = 'applied' | 'replayed' | 'unpaid' | 'ended' | 'review'

const inputSchema = z.object({ userId: z.uuid(), paymentId: z.string().min(1), orderId: z.string().min(1) })

export async function settleWaffoOrder(
  client: RpcClient,
  input: { userId: string; productId: ProductId; paymentId: string; facts: WaffoPaymentFacts; version?: 'v2' },
): Promise<CreditChange> {
  const args = inputSchema.parse({ userId: input.userId, paymentId: input.paymentId, orderId: input.facts.orderId })
  return callRpc(
    client,
    input.version ? 'settle_waffo_order_v2' : 'settle_waffo_order',
    {
      p_user_id: args.userId,
      p_product_id: input.productId,
      p_payment_id: args.paymentId,
      p_order_id: args.orderId,
      p_amount_total: input.facts.amountTotal,
      p_currency: input.facts.currency,
      p_amount_tax: input.facts.amountTax,
      p_method: input.facts.method,
    },
    creditChangeSchema,
  )
}

// One-time orders (order.completed) or a card subscription's charges (subscription.payment_succeeded).
export type WaffoChargeForm = 'one_time' | 'subscription'

// The page language the checkout was opened in, carried in the order metadata.
function track(deps: WaffoFulfilDeps, userId: string, product: SiteProduct, facts: WaffoPaymentFacts, meta: { locale: 'en' | 'zh'; form: WaffoChargeForm; credits?: number; paymentId: string; a7s: { renewal: boolean } }): void {
  ;(deps.trackBuy ?? trackPurchase)(userId, {
    product_id: product.id,
    tier: product.tier,
    interval: product.interval,
    form: meta.form,
    channel: 'waffo',
    method: facts.method,
    amount_usd: facts.subtotalUsd,
    ...(meta.credits !== undefined && { credits: meta.credits }),
  }, meta.locale, meta.paymentId, meta.a7s)
}

// After a grant (never a replay): the Owner hears of the payment. Keyed by the payment id.
function alertReceived(userId: string, product: SiteProduct, paymentId: string, facts: WaffoPaymentFacts, renewal: boolean): void {
  notifyOwner({ kind: 'payment_received', channel: 'waffo', ref: paymentId, userId, productId: product.id,
    amount: { cents: facts.amountTotal, currency: facts.currency }, method: facts.method, renewal })
}

// Every successful Waffo charge grants once: a one-time order, a subscription's first payment and
// each renewal (T50) alike, keyed by the payment id (the eventId of both events). A failed
// renewal sends no payment event, so it grants nothing and paid_until stays.
export async function fulfilWaffoOrder(
  deps: WaffoFulfilDeps,
  event: { eventId: string; timestamp?: string; data: unknown },
  form: WaffoChargeForm = 'one_time',
): Promise<WaffoFulfilOutcome> {
  const order = readWaffoOrder(event.eventId, event.data)
  if (order.paymentStatus !== undefined && order.paymentStatus !== 'succeeded') return 'unpaid'
  if (await endedBefore(deps, order, form, event.timestamp)) return 'ended'
  const product = hasCatalogReceipt(order.orderMetadata)
    ? await boundOrder(deps.db, order, event.eventId, form)
    : deps.products.find(p => p.id === order.orderMetadata.product_id)
  if (!product) throw new AppError('INVALID_INPUT', `waffo order ${event.eventId}: unknown product`)
  const outcome = await settleCharge(deps, order, product, event.eventId, form)
  if (outcome !== 'review') await afterSettlement(deps, order, product, event.eventId, form)
  // F3: the charge's estimated processing fee (also on a replay: keyed, writes once; never throws).
  if (outcome === 'applied' || outcome === 'replayed') await recordWaffoFees(deps.db, event.eventId)
  await saveContactEmail(deps.db, order, event, form)
  return outcome
}

// 联系邮箱: after the money is settled, and also on a replay (keyed by the payment time, writes
// once). Never throws (contact-email.ts).
function saveContactEmail(db: RpcClient, order: WaffoOrder, event: { eventId: string; timestamp?: string; data: unknown }, form: WaffoChargeForm) {
  return recordBuyerContactEmail(db, {
    eventId: event.eventId,
    userId: order.orderMetadata.user_id,
    orderId: order.orderId,
    data: event.data,
    at: isoOf(event.timestamp) ?? isoOf(order.paymentDate) ?? null,
    renewal: form === 'subscription' && (order.periodNumber ?? 1) > 1,
  })
}

function isQuotedRenewal(order: WaffoOrder, form: WaffoChargeForm): boolean {
  if (form !== 'subscription') return false
  if (!order.periodNumber) throw new AppError('INVALID_INPUT', 'Missing quoted subscription period')
  return order.periodNumber > 1
}

// A subscription's charge after its first period.
const isRenewal = (order: WaffoOrder, form: WaffoChargeForm): boolean => form === 'subscription' && (order.periodNumber ?? 1) > 1

async function settleCharge(deps: WaffoFulfilDeps, order: WaffoOrder, product: SiteProduct, paymentId: string, form: WaffoChargeForm) {
  const { user_id: userId, locale } = order.orderMetadata
  const quote = readQuote(order.orderMetadata, product)
  if (quote && isQuotedRenewal(order, form)) {
    const outcome = await settleQuotedRenewal(deps.db, order, paymentId, quote.cents)
    if (outcome === 'applied') {
      const facts = paymentFacts(order, product)
      track(deps, userId, product, facts, { locale, form, credits: quote.credits, paymentId, a7s: { renewal: true } })
      alertReceived(userId, product, paymentId, facts, true)
    }
    return outcome
  }
  const facts = paymentFacts(order, product, quote)
  const change = await settleWaffoOrder(deps.db, { userId, productId: product.id, paymentId, facts, version: quote && 'v2' })
  if (change.applied) {
    track(deps, userId, product, facts, { locale, form, credits: quote?.credits, paymentId, a7s: { renewal: isRenewal(order, form) } })
    alertReceived(userId, product, paymentId, facts, isRenewal(order, form))
  }
  return change.applied ? 'applied' : 'replayed'
}

// Repeat post-settlement effects on webhook redelivery to recover after a partial failure.
async function afterSettlement(deps: WaffoFulfilDeps, order: WaffoOrder, product: SiteProduct, paymentId: string, form: WaffoChargeForm) {
  const { user_id: userId, locale } = order.orderMetadata
  if (form === 'one_time' || order.periodNumber === 1) {
    // The code the session carried (checkout-discount.ts): marked used, and its discount recorded.
    const discount = orderDiscount(order)
    await deps.applyCodes({ channel: 'waffo', reference: paymentId, userId, productId: product.id, locale,
      codeId: discount?.codeId ?? null, amountDiscount: discount ? discountCents(order) : 0 })
  }
  // A membership's charge (first payment or renewal): any other renewing subscription is the
  // plan this one upgraded from (T66). A renewal finds nothing to cancel. Replays too, as on Stripe.
  if (product.tier !== 'pack') await deps.cancelOthers?.(userId, { waffoOrderId: form === 'subscription' ? order.orderId : null })
}

// A subscription charge taken after an upgrade ended its order. When it was taken: the event's
// own time, else its payment date; unknown → not refused.
async function endedBefore(deps: WaffoFulfilDeps, order: WaffoOrder, form: WaffoChargeForm, timestamp: string | undefined): Promise<boolean> {
  const at = isoOf(timestamp) ?? isoOf(order.paymentDate)
  if (form !== 'subscription' || !deps.refuseEnded || !at) return false
  return deps.refuseEnded({ orderId: order.orderId, at, what: 'charge' })
}

function boundOrder(db: RpcClient, order: WaffoOrder, payment: string, form: WaffoChargeForm) {
  const meta = order.orderMetadata
  if (order.orderMerchantExternalId && order.orderMerchantExternalId !== 'v2_' + meta.catalog_attempt) {
    throw new AppError('INVALID_INPUT', 'Waffo attempt mismatch')
  }
  return catalogReceipt(db, meta, {
    channel: 'waffo', priceId: order.productId ?? meta.catalog_price ?? '', unitCents: Number(meta.quoted_usd_cents),
    reference: payment, contract: form === 'subscription' ? order.orderId : null,
    renewal: form === 'subscription' && (order.periodNumber ?? 0) > 1, net: null, discounted: orderDiscount(order) !== null,
  })
}
