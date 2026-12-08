import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { usd } from '../orders/money'
import type { UserCheckouts } from '../orders/unfinished'
import { UNFINISHED_COPY } from '../orders/unfinished-copy'
import { StatusText } from '../orders/unfinished-table'
import { formatBeijing } from '../shell/format'
import { DETAIL_COPY } from './detail-copy'
import type { UserTab } from './dialog-url'

// The person's checkouts beside their payments (Owner 2026-12-08): every payment page they were
// sent to, paid or not, read and worded exactly as 「发起支付未完成」 reads them (same function
// rules, same status words), so the two screens never disagree.
const COPY = DETAIL_COPY.checkouts
const LIST = UNFINISHED_COPY
const COLUMNS = ['createdAt', 'product', 'channel', 'method', 'status'] as const

export function CheckoutsBlock({ checkouts }: { checkouts: UserCheckouts | null }) {
  return (
    <section className="grid gap-2">
      <h2 className="font-semibold">{COPY.title(checkouts?.attempts.length ?? 0)}</h2>
      <p className="text-xs text-muted-foreground">{COPY.intro}</p>
      {checkouts === null ? <p className="text-sm text-muted-foreground">{COPY.failed}</p> : null}
      {checkouts?.attempts.length === 0 ? <p className="text-sm text-muted-foreground">{COPY.empty}</p> : null}
      {checkouts && checkouts.attempts.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              {COLUMNS.map((column) => (
                <TableHead key={column} className="whitespace-nowrap">
                  {COPY.columns[column]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {checkouts.attempts.map((row) => (
              <TableRow key={row.token}>
                <TableCell className="font-mono text-xs whitespace-nowrap">{formatBeijing(row.createdAt)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <span className="font-mono text-xs">{row.productId}</span>
                  <span className="block text-xs tabular-nums">
                    {usd.format(row.netCents / 100)} · {LIST.forms[row.form] ?? row.form}
                  </span>
                </TableCell>
                <TableCell className="text-xs">{LIST.channels[row.channel]}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">{LIST.methods[row.method] ?? row.method}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">
                  <StatusText row={row} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </section>
  )
}

// 概览's one line on money: payments made, checkouts left unpaid, the latest checkout.
export function PaymentSummary({ checkouts, onTab }: { checkouts: UserCheckouts | null; onTab: (tab: UserTab) => void }) {
  return (
    <section className="grid min-w-0 gap-1 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{COPY.summaryTitle}</h3>
        <button type="button" onClick={() => onTab('payments')} className="min-h-8 text-sm text-primary hover:underline">
          {COPY.open}
        </button>
      </div>
      {checkouts === null ? (
        <p className="text-muted-foreground">{COPY.failed}</p>
      ) : (
        <p className="tabular-nums">{COPY.summary(checkouts.payments, checkouts.unfinished, formatBeijing(checkouts.lastAt))}</p>
      )}
    </section>
  )
}
