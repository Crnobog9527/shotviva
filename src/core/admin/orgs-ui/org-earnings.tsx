import Link from 'next/link'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { StatusBadge } from '../ui/status-badge'
import { formatBeijing } from '../shell/format'
import { commissionState, commissionsHref, cny, payoutState, payoutsHref, usd } from '../orgs/earnings'
import { EARNINGS_COPY as COPY } from '../orgs/earnings-copy'
import { Card } from './fields'

export type EarningCommission = { id: string; createdAt: string; paymentId: string; level: number; rateBp: number; baseUsd: number; amount: number; status: string }
export type EarningPayout = { id: string; period: string; amount: number; payable: number | null; status: string; paidAt: string | null; paidCnyFen: number | null; reference: string | null }

const LINK = 'inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline'
const NUM = 'text-right font-mono tabular-nums whitespace-nowrap'

function Commissions({ account, rows, more }: { account: string; rows: EarningCommission[]; more: boolean }) {
  const href = commissionsHref(account)
  return (
    <Card title={COPY.commissionsTitle} hint={more ? COPY.latestOnly(rows.length) : COPY.commissionsHint}>
      <Link href={href} className={`${LINK} w-fit`}>{COPY.commissionsOpen} →</Link>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{COPY.commissionsEmpty}</p> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{COPY.colTime}</TableHead>
              <TableHead>{COPY.colPayment}</TableHead>
              <TableHead>{COPY.colLevel}</TableHead>
              <TableHead className="text-right">{COPY.colBase}</TableHead>
              <TableHead className="text-right">{COPY.colRate}</TableHead>
              <TableHead className="text-right">{COPY.colAmount}</TableHead>
              <TableHead>{COPY.colStatus}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const state = commissionState(r.status)
              return (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">{formatBeijing(r.createdAt)}</TableCell>
                  <TableCell className="font-mono"><Link className="underline-offset-4 hover:underline" href={href}>{r.paymentId}</Link></TableCell>
                  <TableCell>{COPY.level(r.level)}</TableCell>
                  <TableCell className={NUM}>{usd(r.baseUsd)}</TableCell>
                  <TableCell className={NUM}>{r.rateBp / 100}%</TableCell>
                  <TableCell className={NUM}>{usd(r.amount)}</TableCell>
                  <TableCell><StatusBadge tone={state.tone}>{state.label}</StatusBadge></TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}

function Payouts({ account, rows, more }: { account: string; rows: EarningPayout[]; more: boolean }) {
  const href = payoutsHref(account)
  return (
    <Card title={COPY.payoutsTitle} hint={more ? COPY.payoutsLatestOnly(rows.length) : COPY.payoutsHint}>
      <Link href={href} className={`${LINK} w-fit`}>{COPY.payoutsOpen} →</Link>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{COPY.payoutsEmpty}</p> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{COPY.colPeriod}</TableHead>
              <TableHead className="text-right">{COPY.colAmount}</TableHead>
              <TableHead className="text-right">{COPY.colPayable}</TableHead>
              <TableHead>{COPY.colStatus}</TableHead>
              <TableHead>{COPY.colPaid}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const state = payoutState(r.status)
              return (
                <TableRow key={r.id}>
                  <TableCell className="font-mono whitespace-nowrap"><Link className="underline-offset-4 hover:underline" href={href}>{r.period}</Link></TableCell>
                  <TableCell className={NUM}>{usd(r.amount)}</TableCell>
                  <TableCell className={NUM}>{r.payable === null ? '—' : usd(r.payable)}</TableCell>
                  <TableCell><StatusBadge tone={state.tone}>{state.label}</StatusBadge></TableCell>
                  <TableCell className="min-w-32 [overflow-wrap:anywhere]">
                    {r.paidAt ? [formatBeijing(r.paidAt), r.paidCnyFen === null ? null : cny(r.paidCnyFen), r.reference].filter(Boolean).join(' · ') : '—'}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}

type Props = { account: string | null; commissions: EarningCommission[]; commissionsMore: boolean; payouts: EarningPayout[]; payoutsMore: boolean }

// 佣金与结算 (Owner 2026-12-03): the org affiliate account's latest commissions and statements,
// read-only; every row links to the 联盟营销 tab where it is released, voided or paid today.
export function OrgEarnings({ account, commissions, commissionsMore, payouts, payoutsMore }: Props) {
  if (!account) return <Card title={COPY.title}><p className="text-sm text-muted-foreground">{COPY.noAccount}</p></Card>
  return (
    <>
      <Commissions account={account} rows={commissions} more={commissionsMore} />
      <Payouts account={account} rows={payouts} more={payoutsMore} />
    </>
  )
}
