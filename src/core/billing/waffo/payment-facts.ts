import { z } from 'zod'

import { type SiteProduct } from '../../config'
import { productIdSchema } from '../../config/product-id'
import { AppError } from '../../errors'
import type { CheckoutPrice } from '../checkout-price'
import type { RecordedMethod } from '../stripe/catalog'

// What a signed order.completed says was bought and paid (docs.waffo.ai "Webhooks", data
// fields). Who and what come from the order metadata our checkout set with the API key; the
// amounts are Waffo's display strings ("21.49"), turned into cents for payments (T10).

function fromJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

// orderMetadata is documented as an object; accept a JSON string too rather than drop a payment.
// `locale` is analytics only (ARCHITECTURE §16.2); orders created before T21 have none.
export const metadataSchema = z.preprocess(
  fromJson,
  z.object({ user_id: z.uuid(), product_id: productIdSchema,
    catalog_revision:z.string().optional(), catalog_attempt:z.string().optional(), catalog_price:z.string().optional(),
    quoted_credits: z.string().optional(), pricing_version: z.string().optional(), quoted_usd_cents: z.string().optional(), pack_member_tier: z.string().optional(),
    // A campaign code on the session (checkout-discount.ts). All five or none.
    code_id: z.uuid().optional(), discount_percent: z.string().regex(/^[1-9]\d?$/).optional(),
    discount_periods: z.string().regex(/^([1-9]\d{0,3}|forever)$/).optional(), quoted_net_cents: z.string().regex(/^[1-9]\d{0,8}$/).optional(),
    locale: z.enum(['en', 'zh']).catch('en').default('en') }),
)
const money = z.string().regex(/^\d{1,7}(\.\d{1,2})?$/)

const orderSchema = z.object({
  orderId: z.string().min(1),
  productId: z.string().optional(),
  orderMetadata: metadataSchema,
  orderMerchantExternalId: z.string().optional(),
  currency: z.string().regex(/^[A-Za-z]{3}$/).optional(),
  paymentStatus: z.string().optional(),
  periodNumber: z.number().int().positive().optional(),
  // "2026-03-10": when the charge was taken, for refusing a charge on an order an upgrade ended (T66).
  paymentDate: z.string().optional(),
  paymentMethod: z.string().optional(),
  paymentMethodBrand: z.string().optional(),
  // What the channel actually took, tax included; omitted when the channel reported none.
  chargedAmount: money.optional(),
  listPrice: z.object({ total: money.optional(), subtotal: money.optional(), taxAmount: money.optional() }).optional(),
})
export type WaffoOrder = z.infer<typeof orderSchema>

// The code an order was opened with: which billing periods it discounts and what Waffo takes
// before tax for each of them (its own rounding, worked out at checkout).
export type OrderDiscount = { codeId: string; percent: number; periods: number | 'forever'; netCents: number }

export function orderDiscount(order: WaffoOrder): OrderDiscount | null {
  const { code_id: codeId, discount_percent: percent, discount_periods: periods, quoted_net_cents: net } = order.orderMetadata
  if (codeId === undefined && percent === undefined && periods === undefined && net === undefined) return null
  if (!codeId || !percent || !periods || !net) throw new AppError('INVALID_INPUT', 'Incomplete Waffo discount metadata')
  return { codeId, percent: Number(percent), periods: periods === 'forever' ? 'forever' : Number(periods), netCents: Number(net) }
}

// What this charge should take before tax: the discounted amount while the coupon lasts.
export function expectedNetCents(quoted: number, discount: OrderDiscount | null, period: number): number {
  if (!discount) return quoted
  return discount.periods === 'forever' || period <= discount.periods ? discount.netCents : quoted
}

// Waffo works a discount out on its own and we only know its rule from tests; a tax line can move
// the split of a tax-inclusive discount by a cent. A discounted amount within one cent of ours is
// accepted as charged; anything further off is refused (or sent to review on a renewal).
export const acceptedNet = (charged: number, expected: number, quoted: number): boolean =>
  charged === expected || (expected !== quoted && Math.abs(charged - expected) <= 1)

// The discount actually given before tax, for payments.amount_discount (Stripe's basis):
// Waffo keeps `subtotal` at the list price and discounts `total` and `taxAmount`.
export function discountCents(order: WaffoOrder): number {
  const list = order.listPrice
  if (!list?.subtotal || !order.chargedAmount) return 0
  const net = toCents(order.chargedAmount) - toCents(list.taxAmount ?? '0')
  return Math.max(0, toCents(list.subtotal) - net)
}

export type WaffoPaymentFacts = {
  orderId: string
  amountTotal: number
  amountTax: number
  currency: string
  method: RecordedMethod
  // Before tax, for the PostHog purchase event (same basis as Stripe's).
  subtotalUsd: number
}

export function readWaffoOrder(eventId: string, data: unknown): WaffoOrder {
  const order = orderSchema.safeParse(data)
  if (!order.success) throw new AppError('INVALID_INPUT', `waffo order ${eventId}: metadata`)
  if (order.data.orderMerchantExternalId?.startsWith('v2_') && order.data.orderMetadata.pricing_version !== 'v2') throw new AppError('INVALID_INPUT', 'Missing Waffo order pricing version')
  return order.data
}

export function toCents(amount: string): number {
  const [whole = '0', fraction = ''] = amount.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

// The method Waffo actually charged, not the one picked on the paywall (docs.waffo.ai "Webhooks":
// `paymentMethod` "card" | "ewallet" ..., `paymentMethodBrand` an open string such as "wechatpay",
// "alipay", "alipayhk", "visa"). WeChat Pay and Alipay are told apart by the brand, since both
// arrive as an ewallet; cards, Apple Pay and Google Pay all record as card. This is the field the
// processing fee is worked out from (card 3.9% + $0.50, wallets 3.9%), so it never touches amounts.
export function chargedMethod(order: Pick<WaffoOrder, 'paymentMethod' | 'paymentMethodBrand'>): RecordedMethod {
  const seen = `${order.paymentMethod ?? ''} ${order.paymentMethodBrand ?? ''}`.toLowerCase().replace(/[\s_-]/g, '')
  if (seen.includes('wechat') || seen.includes('weixin')) return 'wechat_pay'
  if (seen.includes('alipay')) return 'alipay'
  return 'card'
}

const legacyAnnualCents: Partial<Record<SiteProduct['id'], number>> = { starter_yearly: 19100, pro_yearly: 47900, max_yearly: 71300 }

function legacyPriceCents(product: SiteProduct) {
  return legacyAnnualCents[product.id] ?? Math.round(product.priceUsd * 100)
}

// A legacy paid order is never refused for a missing amount: the site price stands in for it.
export function paymentFacts(order: WaffoOrder, product: SiteProduct, quote?: CheckoutPrice): WaffoPaymentFacts {
  const list = order.listPrice
  // Legacy signed notifications could omit totals. Keep the agreed v1 annual price on those retries.
  const fallback = legacyPriceCents(product)
  const total = order.chargedAmount ?? list?.total
  const amountTotal = total ? toCents(total) : fallback
  const amountTax = Math.min(list?.taxAmount ? toCents(list.taxAmount) : 0, amountTotal)
  const subtotal = list?.subtotal ? toCents(list.subtotal) : amountTotal - amountTax
  if (quote) verifyCharge(order, quote.cents, subtotal, amountTotal - amountTax)
  return {
    orderId: order.orderId,
    amountTotal,
    amountTax,
    currency: (order.currency ?? 'usd').toLowerCase(),
    method: chargedMethod(order),
    subtotalUsd: revenueCents(order, subtotal, amountTotal - amountTax) / 100,
  }
}

// Revenue for analytics is what was taken before tax: on a discounted order Waffo keeps the
// subtotal at the list price, so the discounted net stands in for it.
const revenueCents = (order: WaffoOrder, subtotal: number, net: number) => (orderDiscount(order) ? net : subtotal)

function verifyCharge(order: WaffoOrder, quoted: number, subtotal: number, net: number) {
  const expected = expectedNetCents(quoted, orderDiscount(order), order.periodNumber ?? 1)
  if (!order.chargedAmount || order.currency?.toLowerCase() !== 'usd') throw new AppError('INVALID_INPUT', 'Missing USD charge for quoted order')
  if (!acceptedNet(net, expected, quoted) || subtotal !== quoted) throw new AppError('INVALID_INPUT', 'Paid Waffo amount differs from quoted price')
}
