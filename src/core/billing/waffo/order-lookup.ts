import 'server-only'

import { z } from 'zod'

import { logger } from '../../logger'
import { readWaffoGraphql } from './client'
import { waffoConfig } from './config'
import { isoOf } from './subscription-sync'

// What Waffo's dashboard knows about our checkouts, so the admin can match the two (Owner
// 2026-12-08). Read only, one request for a page of attempts, and no buyer fields are asked for.
// A checkout has no Waffo order until the buyer submits Waffo's page.

export type WaffoPaymentStatus = 'pending' | 'succeeded' | 'failed' | 'canceled'

export type WaffoOrderRef = {
  orderId: string
  createdAt: string | null
  // When Waffo closed an order that was never paid (its own time, not our page expiry).
  closedAt: string | null
  timedOut: boolean
  payments: { id: string; status: string }[]
}

// The attempt's external order id (checkout.ts), which Waffo's search box accepts.
export const waffoExternalId = (token: string) => `v2_${token}`

const FIELDS = 'id status createdAt updatedAt orderMerchantExternalId payments { id status failureReason createdAt }'
const QUERY = `query($s: String!, $ids: [String!]!) {
  onetimeOrders(storeId: $s, limit: 100, filter: { orderMerchantExternalId: { in: $ids } }) { ${FIELDS} }
  subscriptionOrders(storeId: $s, limit: 100, filter: { orderMerchantExternalId: { in: $ids } }) { ${FIELDS} }
}`
// The admin page waits for this, so it gives up long before the client's own timeout.
const TIMEOUT_MS = 4_000

const orderSchema = z.object({
  id: z.string().min(1),
  status: z.string(),
  createdAt: z.string().nullish(),
  updatedAt: z.string().nullish(),
  orderMerchantExternalId: z.string(),
  payments: z.array(z.object({ id: z.string().min(1), status: z.string(), failureReason: z.string().nullish(), createdAt: z.string().nullish() })).nullish(),
})
const answerSchema = z.object({ onetimeOrders: z.array(orderSchema), subscriptionOrders: z.array(orderSchema) })

type Order = z.infer<typeof orderSchema>

const byCreatedAt = (a: { createdAt?: string | null }, b: { createdAt?: string | null }) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')

// Waffo closes an unpaid order by adding a canceled payment; that row's time is the one its
// transaction list shows. Without it, a canceled or closed order's last change is the close.
// A paid order that was canceled later (a subscription) is not a closed checkout.
const CLOSED_STATUSES = new Set(['canceled', 'closed'])

function closing(order: Order): { closedAt: string | null; timedOut: boolean } {
  const open = { closedAt: null, timedOut: false }
  const payments = order.payments ?? []
  if (payments.some((p) => p.status === 'succeeded')) return open
  const canceled = payments.filter((p) => p.status === 'canceled').sort(byCreatedAt).at(-1)
  if (!canceled && !CLOSED_STATUSES.has(order.status)) return open
  return {
    closedAt: isoOf(canceled?.createdAt ?? order.updatedAt ?? undefined),
    timedOut: /timeout close/i.test(canceled?.failureReason ?? ''),
  }
}

function toRef(order: Order): WaffoOrderRef {
  return {
    orderId: order.id,
    createdAt: isoOf(order.createdAt ?? undefined),
    ...closing(order),
    payments: (order.payments ?? []).map((p) => ({ id: p.id, status: p.status })),
  }
}

// Orders by attempt token, oldest first. null = Waffo could not be asked (the page still renders);
// a token missing from the map = Waffo has no order for it.
export async function lookupWaffoOrders(tokens: string[], request: typeof fetch = fetch): Promise<Map<string, WaffoOrderRef[]> | null> {
  if (tokens.length === 0) return new Map()
  try {
    const tokenOf = new Map(tokens.map((token) => [waffoExternalId(token), token]))
    const quick: typeof fetch = (url, init) => request(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    const data = answerSchema.parse(await readWaffoGraphql(QUERY, { s: waffoConfig().storeId, ids: [...tokenOf.keys()] }, quick))
    const found = new Map<string, WaffoOrderRef[]>()
    const orders = [...data.onetimeOrders, ...data.subscriptionOrders].sort(byCreatedAt)
    for (const order of orders) {
      const token = tokenOf.get(order.orderMerchantExternalId)
      if (token) found.set(token, [...(found.get(token) ?? []), toRef(order)])
    }
    return found
  } catch (error) {
    // The error's name only: a parse error could quote Waffo's answer.
    logger.warn('waffo.order_lookup_failed', { error: error instanceof Error ? error.name : 'unknown' })
    return null
  }
}
