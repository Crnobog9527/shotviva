import Link from 'next/link'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { StatusBadge, type StatusTone } from '../ui/status-badge'
import { formatBeijing } from '../shell/format'
import { ORGS_COPY } from '../orgs/copy'
import { CREDITS_COPY as COPY } from '../orgs/credits-copy'
import type { OrgPromoSheet } from '../orgs/promo-month'
import { Card } from './fields'
import { num } from './format'

const TONE: Record<string, StatusTone> = { pending: 'todo', granted: 'ok', rejected: 'bad', lapsed: 'idle', voided: 'idle' }

function SheetStatus({ sheet }: { sheet: OrgPromoSheet }) {
  const key = sheet.voided ? 'voided' : sheet.status
  return <StatusBadge tone={TONE[key] ?? 'idle'}>{ORGS_COPY.promoStatus[key] ?? key}</StatusBadge>
}

// 积分 › 月度推广发放单: this org's latest sheets, read-only; acting on them happens under
// 企业客户 › 月度发放单, filtered to this org across all months.
export function PromoSheets({ orgName, sheets, shown }: { orgName: string; sheets: OrgPromoSheet[]; shown: number }) {
  const href = `/admin/orgs?${new URLSearchParams({ tab: 'promo', q: orgName, month: 'all' })}`
  return (
    <Card title={COPY.sheetsTitle} hint={sheets.length >= shown ? `${COPY.sheetsHint} ${COPY.sheetsLimit(shown)}` : COPY.sheetsHint}>
      <Link href={href} className="inline-flex min-h-11 w-fit items-center text-sm text-primary underline-offset-4 hover:underline">{COPY.sheetsOpen} →</Link>
      {sheets.length === 0 ? <p className="text-sm text-muted-foreground">{COPY.sheetsEmpty}</p> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{COPY.colMonth}</TableHead>
              <TableHead className="text-right">{COPY.colTotal}</TableHead>
              <TableHead>{COPY.colStatus}</TableHead>
              <TableHead>{COPY.colDecided}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sheets.map((sheet) => (
              <TableRow key={sheet.period}>
                <TableCell className="font-mono whitespace-nowrap">{sheet.period}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{num(sheet.total)}</TableCell>
                <TableCell><SheetStatus sheet={sheet} /></TableCell>
                <TableCell className="whitespace-nowrap">{sheet.decidedAt ? formatBeijing(sheet.decidedAt) : '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}
