import Link from 'next/link'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { usd } from '../orders/money'
import type { BusinessWindow } from './business'
import { OVERVIEW_COPY as COPY_ALL } from './copy'

const COPY = COPY_ALL.business
const number = new Intl.NumberFormat('zh-CN')
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })

type Cell = { value: string; hint?: string; alert?: boolean }
type Row = { key: keyof typeof COPY.rows; cell: (w: BusinessWindow) => Cell }

const ROWS: readonly Row[] = [
  { key: 'signups', cell: (w) => ({ value: number.format(w.signups) }) },
  { key: 'newPaying', cell: (w) => ({ value: number.format(w.newPaying) }) },
  { key: 'revenue', cell: (w) => ({ value: w.revenueUsd === null ? '—' : usd.format(w.revenueUsd), hint: COPY.revenueHint(w.purchases) }) },
  { key: 'jobs', cell: (w) => ({ value: number.format(w.jobs) }) },
  { key: 'successRate', cell: (w) => ({ value: w.successRate === null ? '—' : percent.format(w.successRate), hint: COPY.successHint(w.succeeded, w.failed) }) },
  { key: 'cost', cell: (w) => ({ value: usd.format(w.costUsd), hint: w.uncosted > 0 ? COPY.costHint(w.uncosted) : undefined }) },
  {
    key: 'margin',
    cell: (w) => ({
      value: w.marginUsd === null ? '—' : usd.format(w.marginUsd),
      hint: w.marginRate === null ? undefined : COPY.marginHint(percent.format(w.marginRate)),
      alert: w.marginUsd !== null && w.marginUsd < 0,
    }),
  },
]

// The three windows side by side, one row per metric: the numbers that answer 「生意怎么样」.
export function BusinessTable({ windows, days }: { windows: BusinessWindow[]; days: number }) {
  const title = (w: BusinessWindow) => (w.key === 'period' ? COPY_ALL.windows.period(days) : COPY_ALL.windows[w.key])
  return (
    <div className="grid gap-2">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{COPY.metric}</TableHead>
            {windows.map((w) => <TableHead key={w.key} className="text-right">{title(w)}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {ROWS.map((row) => (
            <TableRow key={row.key}>
              <TableCell className="font-medium">{COPY.rows[row.key]}</TableCell>
              {windows.map((w) => {
                const cell = row.cell(w)
                return (
                  <TableCell key={w.key} className="text-right">
                    <span className={`font-mono tabular-nums ${cell.alert ? 'text-destructive' : ''}`}>{cell.value}</span>
                    {cell.hint ? <span className="block text-xs text-muted-foreground">{cell.hint}</span> : null}
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-xs text-muted-foreground">
        {COPY.definition} <Link href="/admin/orders" className="underline">{COPY.definitionLink}</Link>
      </p>
    </div>
  )
}

export function OrgNote() {
  return (
    <div className="rounded-lg border border-dashed border-border p-3 text-sm">
      <p className="font-medium">{COPY.org.title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{COPY.org.body}</p>
      <Link href="/admin/orgs" className="mt-1 inline-block text-xs underline">{COPY.org.link}</Link>
    </div>
  )
}
