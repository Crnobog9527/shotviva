import { CopyText } from '@/core/ui/copy-text'

import { formatBeijing } from '../shell/format'
import type { AdminCheckoutAttempt } from './unfinished'
import { UNFINISHED_COPY } from './unfinished-copy'

// The identifiers Waffo's dashboard search takes, each one a press to copy (Owner 2026-12-08).
// Waffo has no documented address for a single order, so there is no link.
const COPY = UNFINISHED_COPY.waffo

function Id({ name, value, note }: { name: string; value: string; note?: string }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1 text-[11px]">
      <span className="shrink-0 text-muted-foreground">{name}</span>
      <CopyText value={value} label={COPY.copy(name)} copied={COPY.copied} className="text-left" />
      {note ? <span className="shrink-0 text-muted-foreground">{note}</span> : null}
    </span>
  )
}

export function WaffoRefs({ waffo }: { waffo: AdminCheckoutAttempt['waffo'] }) {
  if (!waffo) return null
  const orders = waffo.orders
  return (
    <div className="mt-1 grid max-w-80 min-w-0 gap-1">
      <Id name={COPY.externalId} value={waffo.externalId} />
      {orders === null ? <span className="text-muted-foreground">{COPY.unavailable}</span> : null}
      {orders?.length === 0 ? <span className="text-muted-foreground">{COPY.none}</span> : null}
      {orders?.map((order) => (
        <div key={order.orderId} className="grid min-w-0 gap-0.5">
          <Id name={COPY.orderId} value={order.orderId} />
          {order.payments.map((payment) => (
            <Id key={payment.id} name={COPY.paymentId} value={payment.id} note={COPY.payments[payment.status] ?? payment.status} />
          ))}
          {order.createdAt ? (
            <span className="tabular-nums">
              {COPY.ordered} {formatBeijing(order.createdAt)}
            </span>
          ) : null}
          {order.closedAt ? (
            <span className="tabular-nums">
              {COPY.closed} {formatBeijing(order.closedAt)}
              {order.timedOut ? `（${COPY.timedOut}）` : ''}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  )
}

// 付款记录: a paid Waffo row's ids, from our own payments table.
export function WaffoPaymentRefs({ orderId, paymentId }: { orderId: string | null; paymentId: string | null }) {
  if (!orderId && !paymentId) return <span className="text-xs">—</span>
  return (
    <div className="grid min-w-0 gap-0.5">
      {orderId ? <Id name={COPY.orderId} value={orderId} /> : null}
      {paymentId ? <Id name={COPY.paymentId} value={paymentId} /> : null}
    </div>
  )
}
