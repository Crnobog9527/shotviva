import type { ClawbackActions } from '../clawback-ui'
import type { AcknowledgeActions } from './acknowledge-cell'
import { ORDERS_COPY as COPY } from './copy'
import type { AdminPurchase } from './repository'
import { stripeDashboardUrl } from './source'
import { WaffoPaymentRefs } from './waffo-refs'

// Pieces the payment table and the phone cards share.

// T71 clawback and 1881 「标记已知晓」, both optional (absent outside the orders page).
export type PurchaseActions = { clawback?: ClawbackActions; acknowledge?: AcknowledgeActions }

export function ProviderLink({ row, stripeLive }: { row: AdminPurchase; stripeLive: boolean }) {
  if (row.channel === 'waffo') return <WaffoPaymentRefs orderId={row.providerId} paymentId={row.waffoPaymentId} />
  if (!row.providerId) return <span className="font-mono text-xs">{COPY.noLink}</span>
  return (
    <a href={stripeDashboardUrl(row.providerId, stripeLive)} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">
      {COPY.openInStripe}
    </a>
  )
}
