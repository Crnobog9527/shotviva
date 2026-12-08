import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'
import { cn } from '@/core/ui/cn'

import { formatBeijing } from '../shell/format'
import { UserLink } from '../users-ui/user-link'
import { usd } from './money'
import type { AdminCheckoutAttempt } from './unfinished'
import { UNFINISHED_COPY as COPY } from './unfinished-copy'
import { WaffoRefs } from './waffo-refs'

const COLUMNS = ['createdAt', 'user', 'product', 'channel', 'method', 'status', 'sinceSignup', 'pvuv'] as const

export function UnfinishedTable({ rows }: { rows: AdminCheckoutAttempt[] }) {
  return (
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
        {rows.map((row) => (
          <AttemptRow key={row.token} row={row} />
        ))}
      </TableBody>
    </Table>
  )
}

function AttemptRow({ row }: { row: AdminCheckoutAttempt }) {
  return (
    <TableRow>
      <TableCell className="font-mono text-xs whitespace-nowrap">{formatBeijing(row.createdAt)}</TableCell>
      <TableCell>
        <UserLink userId={row.userId} title={row.contact || row.userId} className="block max-w-44 truncate">
          {row.contact || row.userId.slice(0, 8)}
        </UserLink>
        <Facts row={row} />
      </TableCell>
      <TableCell className="whitespace-nowrap">
        <span className="font-mono text-xs">{row.productId}</span>
        <span className="block text-xs tabular-nums">
          {usd.format(row.netCents / 100)} · {COPY.forms[row.form] ?? row.form}
        </span>
      </TableCell>
      <TableCell className="text-xs">
        {COPY.channels[row.channel]}
        <WaffoRefs waffo={row.waffo} />
      </TableCell>
      <TableCell className="text-xs whitespace-nowrap">{COPY.methods[row.method] ?? row.method}</TableCell>
      <TableCell className="text-xs whitespace-nowrap">
        <StatusText row={row} />
      </TableCell>
      <TableCell className="text-xs whitespace-nowrap tabular-nums">{COPY.sinceSignup(row.minutesFromSignup)}</TableCell>
      <TableCell>
        <PvuvCell row={row} />
      </TableCell>
    </TableRow>
  )
}

// What else the admin needs to judge the person: language, WeChat in-app browser, images made.
export function Facts({ row }: { row: AdminCheckoutAttempt }) {
  const facts = [row.locale ? COPY.locale(row.locale) : null, row.inWechat ? COPY.inWechat : null, COPY.images(row.images)].filter(Boolean)
  return <span className="block text-xs text-muted-foreground">{facts.join(' · ')}</span>
}

export function StatusText({ row }: { row: AdminCheckoutAttempt }) {
  return (
    <>
      <span className={cn(row.status === 'expired' && !row.laterPaid && 'font-medium text-destructive')}>{COPY.status[row.status]}</span>
      {row.status !== 'paid' && row.laterPaid ? <span className="block text-muted-foreground">{COPY.laterPaid}</span> : null}
    </>
  )
}

export function PvuvCell({ row }: { row: AdminCheckoutAttempt }) {
  return (
    <div className="grid gap-0.5">
      <code className="font-mono text-[11px] whitespace-nowrap select-all" title={COPY.pvuvHint}>
        {row.userId}
      </code>
      <a href={COPY.pvuvHref} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">
        {COPY.pvuvOpen}
      </a>
      {row.sessionId ? (
        <span className="block max-w-44 truncate font-mono text-[11px] text-muted-foreground" title={`${COPY.session} ${row.sessionId}`}>
          {COPY.session} {row.sessionId}
        </span>
      ) : null}
    </div>
  )
}
