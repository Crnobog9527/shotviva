import Link from 'next/link'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { formatBeijing } from '../shell/format'
import { ORGS_COPY as COPY } from '../orgs/copy'
import { CREDITS_COPY } from '../orgs/credits-copy'
import type { LedgerRow } from '../orgs/types'
import { Card } from './fields'
import { num, signed } from './format'

const LEDGER_LIMIT = 100

// Who wrote the row: an admin's or the owner's account (opens the user dialog), or the system.
function Actor({ actor }: { actor: LedgerRow['actor'] }) {
  if (!actor) return <span className="text-muted-foreground">{CREDITS_COPY.actorSystem}</span>
  return <Link className="underline-offset-4 hover:underline" href={`/admin/users?user=${actor.userId}`}>{actor.account ?? actor.userId.slice(0, 8)}</Link>
}

export function LedgerTable({ rows }: { rows: LedgerRow[] }) {
  return (
    <Card title={COPY.ledgerTitle} hint={rows.length >= LEDGER_LIMIT ? COPY.ledgerLimit(LEDGER_LIMIT) : undefined}>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{COPY.ledgerEmpty}</p> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{COPY.colTime}</TableHead>
              <TableHead>{COPY.colKind}</TableHead>
              <TableHead className="text-right">{COPY.colDelta}</TableHead>
              <TableHead className="text-right">{COPY.colAfter}</TableHead>
              <TableHead>{COPY.colRef}</TableHead>
              <TableHead className="text-right">{COPY.colCny}</TableHead>
              <TableHead>{COPY.colMember}</TableHead>
              <TableHead>{CREDITS_COPY.colActor}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap">{formatBeijing(row.createdAt)}</TableCell>
                <TableCell className="whitespace-nowrap">{COPY.kinds[row.kind] ?? row.kind}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{signed(row.delta)}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{num(row.poolAfter)}</TableCell>
                <TableCell className="min-w-32 [overflow-wrap:anywhere]">
                  {[row.packageName, row.reference, row.note].filter(Boolean).join(' · ') || '—'}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {row.amountCnyFen === null ? '—' : `¥${(row.amountCnyFen / 100).toFixed(2)}`}
                </TableCell>
                <TableCell className="[overflow-wrap:anywhere]">{row.memberAccount ?? '—'}</TableCell>
                <TableCell className="min-w-32 [overflow-wrap:anywhere]"><Actor actor={row.actor} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}
