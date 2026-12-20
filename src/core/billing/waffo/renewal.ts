import 'server-only'

import { z } from 'zod'

import { notifyOwner } from '../../alerts'
import { callRpc, type RpcClient } from '../rpc'
import { acceptedNet, expectedNetCents, orderDiscount, toCents, type WaffoOrder } from './payment-facts'

const result = z.object({ outcome: z.enum(['applied', 'replayed', 'review']), ticket_id: z.uuid().optional(), reason: z.enum(['amount_mismatch', 'duplicate_payment']).optional() })

export async function settleQuotedRenewal(db: RpcClient, order: WaffoOrder, paymentId: string, list: number) {
  const currency = order.currency?.toLowerCase() ?? null
  const charged = order.chargedAmount === undefined ? null : toCents(order.chargedAmount)
  const tax = toCents(order.listPrice?.taxAmount ?? '0')
  const period = order.periodNumber!
  const terms = renewalTerms(order, list, charged === null ? null : charged - tax)
  const { outcome, ticket_id: ticketId, reason } = await callRpc(db, 'settle_waffo_renewal_v2', {
    p_user_id: order.orderMetadata.user_id, p_product_id: order.orderMetadata.product_id,
    p_order_id: order.orderId, p_period: period, p_payment_id: paymentId, p_quoted: terms.quoted,
    p_charged: charged, p_tax: tax, p_currency: currency, p_subtotal: terms.subtotal,
  }, result)
  // Only the transaction that created the ticket schedules an alert, even if R2 is down.
  if (ticketId) notifyOwner({ kind: 'waffo_renewal_review', orderId: order.orderId, period, ticketId, paymentId, duplicate: reason === 'duplicate_payment', quoted: terms.quoted, charged, tax, currency })
  return outcome
}

// settle_waffo_renewal_v2 compares the charge before tax with p_quoted and the order's subtotal
// with it too. A period the coupon still discounts (code on the order, coupons.ts) is checked
// against the discounted amount, and its subtotal, which Waffo keeps at the list price, against
// the list price here instead; a period after the coupon ran out is checked as before.
function renewalTerms(order: WaffoOrder, list: number, net: number | null) {
  const subtotal = order.listPrice?.subtotal === undefined ? null : toCents(order.listPrice.subtotal)
  const expected = expectedNetCents(list, orderDiscount(order), order.periodNumber!)
  if (expected === list) return { quoted: list, subtotal }
  const quoted = net !== null && acceptedNet(net, expected, list) ? net : expected
  return { quoted, subtotal: subtotal === list ? null : subtotal }
}
