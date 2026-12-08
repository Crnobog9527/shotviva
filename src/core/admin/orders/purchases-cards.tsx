import { Badge } from '@/core/ui/badge'

import { ClawbackButton, ClawbackStatus } from '../clawback-ui'
import { formatBeijing } from '../shell/format'
import { UserIdentityCell } from '../users-ui/identity-cell'
import { AcknowledgeCell } from './acknowledge-cell'
import { ORDERS_COPY as COPY } from './copy'
import { formatMinor } from './money'
import type { AdminPurchase } from './repository'
import { ProviderLink, type PurchaseActions } from './purchase-parts'

type Props = { purchases: AdminPurchase[]; stripeLive: boolean; actions: PurchaseActions }

// Phones: one card per payment, the payer as the user list shows them on top, the amount and status
// beside, so the thirteen columns never need a sideways scroll.
export function PurchaseCards({ purchases, stripeLive, actions }: Props) {
  return (
    <ul className="grid gap-3 md:hidden" aria-label={COPY.purchasesTitle}>
      {purchases.map((row) => (
        <PurchaseCard key={row.id} row={row} stripeLive={stripeLive} actions={actions} />
      ))}
    </ul>
  )
}

function PurchaseCard({ row, stripeLive, actions: { clawback, acknowledge } }: { row: AdminPurchase; stripeLive: boolean; actions: PurchaseActions }) {
  const money = (amount: number) => formatMinor(amount, row.currency)
  return (
    <li className="grid gap-2 rounded-lg border border-border p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <UserIdentityCell user={row.user} />
        </div>
        <div className="grid shrink-0 justify-items-end gap-1 text-right">
          <span className="font-mono font-medium tabular-nums">{money(row.amountTotal)}</span>
          <Badge variant={row.status === 'paid' ? 'secondary' : 'destructive'}>{COPY.statuses[row.status]}</Badge>
        </div>
      </div>
      <p className="text-xs">
        <span className="font-mono">{row.productId}</span> · {COPY.methods[row.method]} · {COPY.forms[row.form]} · {COPY.channels[row.channel]}
        {row.amountRefunded > 0 ? <span className="block text-muted-foreground">{COPY.columns.refunded} {money(row.amountRefunded)}</span> : null}
      </p>
      <p className="text-xs text-muted-foreground tabular-nums">{formatBeijing(row.createdAt)}</p>
      <div className="grid justify-items-start gap-1">
        {row.creditsOrg ? <span className="text-xs text-muted-foreground">{COPY.creditsToOrg(row.creditsOrg.name)}</span> : null}
        <ClawbackStatus clawedBack={row.creditsClawedBack} shortfall={row.clawbackShortfall} />
        {clawback ? <ClawbackButton paymentId={row.id} actions={clawback} /> : null}
        {acknowledge ? <AcknowledgeCell paymentId={row.id} state={row} actions={acknowledge} /> : null}
      </div>
      <div className="min-w-0 overflow-hidden">
        <ProviderLink row={row} stripeLive={stripeLive} />
      </div>
    </li>
  )
}
