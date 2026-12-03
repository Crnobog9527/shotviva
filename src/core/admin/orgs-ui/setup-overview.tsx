import Link from 'next/link'
import type { ReactNode } from 'react'

import { StatusBadge } from '../ui/status-badge'
import { ORGS_COPY } from '../orgs/copy'
import { SETTINGS_COPY as COPY } from '../orgs/settings-copy'
import type { OrgAffiliate, OrgRow } from '../orgs/types'
import { Card } from './fields'

const LINK = 'inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline'

function Row({ label, state, children }: { label: string; state: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-border py-2 last:border-b-0 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">{state}{children}</div>
    </div>
  )
}

function AffiliateState({ org, affiliate }: { org: OrgRow; affiliate: OrgAffiliate | null }) {
  if (!org.affiliateEnabled) return <StatusBadge tone="idle">{COPY.notOn}</StatusBadge>
  return (
    <>
      <StatusBadge tone="ok">{COPY.on}</StatusBadge>
      <span className="text-sm">{COPY.levels(org.affiliateLevels)}</span>
      {affiliate ? (
        <span className="text-sm text-muted-foreground">
          {ORGS_COPY.affAccountStatus}：{ORGS_COPY.affStatus[affiliate.status] ?? affiliate.status}
        </span>
      ) : null}
    </>
  )
}

// 设置 › 这家企业开了什么 (Owner 2026-12-03): the workspace, the enterprise affiliate program and the
// channel partner mark seen from one screen, each with where it is changed today. Read-only.
export function SetupOverview({ org, affiliate, partner }: { org: OrgRow; affiliate: OrgAffiliate | null; partner: boolean }) {
  const promoHref = `/admin/orgs?${new URLSearchParams({ tab: 'promo', q: org.name })}`
  return (
    <Card title={COPY.overviewTitle} hint={COPY.overviewHint}>
      <div>
        <Row label={COPY.workspace} state={<StatusBadge tone={org.status === 'active' ? 'ok' : 'idle'}>{org.status === 'active' ? COPY.on : COPY.off}</StatusBadge>}>
          <span className="text-sm text-muted-foreground">{COPY.editBelow}</span>
        </Row>
        <Row label={COPY.affiliate} state={<AffiliateState org={org} affiliate={affiliate} />}>
          {affiliate ? <Link className={LINK} href={`/admin/affiliates?tab=affiliates&id=${affiliate.userId}`}>{COPY.accountOpen} →</Link> : null}
        </Row>
        <Row label={COPY.partner} state={<StatusBadge tone={partner ? 'ok' : 'idle'}>{partner ? COPY.on : COPY.notOn}</StatusBadge>}>
          {org.affiliateEnabled && affiliate
            ? <Link className={LINK} href={promoHref}>{COPY.partnerOpen} →</Link>
            : <span className="text-sm text-muted-foreground">{COPY.partnerNeedsAffiliate}</span>}
        </Row>
      </div>
    </Card>
  )
}
