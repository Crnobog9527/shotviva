import { Badge } from '@/core/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { formatBeijing } from '../shell/format'
import { AcknowledgeCell } from './acknowledge-cell'
import { ORDERS_COPY as COPY } from './copy'
import { formatMinor } from './money'
import type { AdminPurchase } from './repository'
import { ClawbackButton, ClawbackStatus } from '../clawback-ui'
import { UserIdentityCell } from '../users-ui/identity-cell'
import { PurchaseCards } from './purchases-cards'
import { ProviderLink, type PurchaseActions } from './purchase-parts'

export type { PurchaseActions } from './purchase-parts'

// ARCHITECTURE §10: time, buyer, product, amount, method, channel, status, link. Amounts are
// what was charged (payments, T10), in the charge's own currency.
const COLUMNS = ['createdAt', 'email', 'product', 'amount', 'discount', 'tax', 'refunded', 'credits', 'method', 'form', 'channel', 'status', 'link'] as const

type RowProps = { row: AdminPurchase; stripeLive: boolean; actions: PurchaseActions }

function PurchaseRow({ row, stripeLive, actions: { clawback, acknowledge } }: RowProps) {
  const money = (amount: number) => formatMinor(amount, row.currency)
  return (
    <TableRow>
      <TableCell className="font-mono text-xs whitespace-nowrap">{formatBeijing(row.createdAt)}</TableCell>
      <TableCell className="max-w-60 min-w-44 align-top whitespace-normal">
        <UserIdentityCell user={row.user} />
      </TableCell>
      <TableCell className="font-mono text-xs">{row.productId}</TableCell>
      <TableCell className="font-mono">{money(row.amountTotal)}</TableCell>
      <TableCell className="font-mono text-xs">{money(row.amountDiscount)}</TableCell>
      <TableCell className="font-mono text-xs">{money(row.amountTax)}</TableCell>
      <TableCell className="font-mono text-xs">{row.amountRefunded > 0 ? money(row.amountRefunded) : COPY.noLink}</TableCell>
      <TableCell>
        <span className="grid gap-1">
          {row.creditsOrg ? <span className="text-xs text-muted-foreground" title={row.creditsOrg.id}>{COPY.creditsToOrg(row.creditsOrg.name)}</span> : null}
          <ClawbackStatus clawedBack={row.creditsClawedBack} shortfall={row.clawbackShortfall} />
          {clawback ? <ClawbackButton paymentId={row.id} actions={clawback} /> : null}
        </span>
      </TableCell>
      <TableCell className="text-xs">{COPY.methods[row.method]}</TableCell>
      <TableCell className="text-xs">{COPY.forms[row.form]}</TableCell>
      <TableCell className="text-xs">{COPY.channels[row.channel]}</TableCell>
      <TableCell>
        <span className="grid justify-items-start gap-1">
          <Badge variant={row.status === 'paid' ? 'secondary' : 'destructive'}>{COPY.statuses[row.status]}</Badge>
          {acknowledge ? <AcknowledgeCell paymentId={row.id} state={row} actions={acknowledge} /> : null}
        </span>
      </TableCell>
      <TableCell>
        <ProviderLink row={row} stripeLive={stripeLive} />
      </TableCell>
    </TableRow>
  )
}

type TableProps = { purchases: AdminPurchase[]; stripeLive: boolean; actions?: PurchaseActions; empty?: string }

export function PurchasesTable({ purchases, stripeLive, actions = {}, empty = COPY.noPurchases }: TableProps) {
  if (purchases.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <>
    <PurchaseCards purchases={purchases} stripeLive={stripeLive} actions={actions} />
    <div className="hidden md:block">
    <Table>
      <TableHeader>
        <TableRow>
          {COLUMNS.map((column) => (
            <TableHead key={column}>{COPY.columns[column]}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {purchases.map((row) => (
          <PurchaseRow key={row.id} row={row} stripeLive={stripeLive} actions={actions} />
        ))}
      </TableBody>
    </Table>
    </div>
    </>
  )
}
