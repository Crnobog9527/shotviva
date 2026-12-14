// Server reporting to A7s (https://a7s.ai/docs/server-side.md, /docs/revenue.md): one endpoint,
// POST /api/collect with the site's secret key, for the payments our webhooks confirmed and for
// automated clients (AI crawlers) fetching pages. The key is read from A7S_SECRET_KEY on the
// server only, never logged, never sent anywhere else. Nothing here throws or delays a response:
// callers run it after the response (after / waitUntil), bounded to five seconds.

import { A7S_ORIGIN } from './config'

export const A7S_COLLECT_URL = `${A7S_ORIGIN}/api/collect`
const SEND_TIMEOUT_MS = 5_000

type Fetch = (input: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status'>>

export type A7sPayment = {
  kind: 'payment' | 'renewal'
  order_id: string
  amount: number
  currency: string
  t: number
}

// A confirmed payment as A7s takes it: the payment's own id (A7s ignores the same kind and id
// again, so a webhook replay never counts twice) and the amount in currency units. Null when
// something it needs is missing.
export function a7sPayment(input: { kind: A7sPayment['kind']; orderId: string | undefined; amountUsd: unknown; at: Date }): A7sPayment | null {
  const { orderId, amountUsd } = input
  if (!orderId || orderId.length > 256 || typeof amountUsd !== 'number' || !Number.isFinite(amountUsd) || amountUsd <= 0) return null
  const payment: A7sPayment = { kind: input.kind, order_id: orderId, amount: amountUsd, currency: 'USD', t: Math.floor(input.at.getTime() / 1000) }
  return payment
}

// Never throws. A refusal is one warn line with the status only (no key, no payload).
export async function sendToA7s(secret: string, events: unknown[], warn: (message: string, data: Record<string, unknown>) => void, doFetch: Fetch = fetch): Promise<void> {
  try {
    const response = await doFetch(A7S_COLLECT_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ events }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (!response.ok) warn('a7s collect rejected', { status: response.status })
  } catch (error) {
    warn('a7s collect not sent', { error: error instanceof Error ? error.name : 'unknown' })
  }
}
