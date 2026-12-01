import Link from 'next/link'

import { StatCard } from '../shell/admin-blocks'
import { formatBeijing } from '../shell/format'
import { ORGS_COPY as COPY } from '../orgs/copy'
import { promoPoolState } from '../orgs/pools'
import type { OrgPromoMonth } from '../orgs/promo-month'
import type { OrgDetail } from '../orgs/types'
import { num } from './views'

// 概览: the paid pool and the promotion pool as two cards (ARCHITECTURE §6.5, migration 1890), each
// with what active members still hold of that kind, and this month's channel partner grant sheet.

function promoHint(detail: OrgDetail, held: number, now: Date): string {
  const state = promoPoolState(detail.org, now)
  if (state.kind === 'live') return COPY.promoPoolLive(formatBeijing(state.expiresAt) ?? '', num(held))
  if (state.kind === 'overdue') return COPY.promoPoolOverdue(formatBeijing(state.expiresAt) ?? '')
  return COPY.promoPoolNone
}

function PromoMonthCard({ orgName, month }: { orgName: string; month: OrgPromoMonth }) {
  const href = `/admin/affiliates?${new URLSearchParams({ tab: 'promo', month: month.period, q: orgName })}`
  const status = month.total === null ? null : COPY.promoStatus[month.voided ? 'voided' : month.status] ?? month.status
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{COPY.promoSheet}</p>
      <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{month.total === null ? '—' : num(month.total)}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {status === null ? COPY.promoSheetNone : COPY.promoSheetHint(month.period, status)}
        {' · '}
        <Link href={href} className="text-primary underline-offset-4 hover:underline">{COPY.promoSheetLink}</Link>
      </p>
    </div>
  )
}

export function PoolCards({ detail, promoMonth, now }: { detail: OrgDetail; promoMonth: OrgPromoMonth; now: Date }) {
  const active = detail.members.filter((m) => m.status === 'active')
  const heldPaid = active.reduce((sum, m) => sum + m.heldCredits, 0)
  const heldPromo = active.reduce((sum, m) => sum + m.heldPromoCredits, 0)
  return (
    <>
      <StatCard title={COPY.paidPool} value={num(detail.org.poolCredits)} hint={COPY.paidPoolHint(num(heldPaid))} />
      <StatCard title={COPY.promoPool} value={num(detail.org.promoPoolCredits)} hint={promoHint(detail, heldPromo, now)} />
      <PromoMonthCard orgName={detail.org.name} month={promoMonth} />
    </>
  )
}
