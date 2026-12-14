import type { ReactNode } from 'react'

import { Button } from '@/core/ui/button'

import type { JobSupportActions } from '../support-ui'
import { DetailTabPanel } from '../ui/detail-tabs'
import type { UserDetailData } from '../users/detail-types'
import { GraylumBlock, RequestsBlock, SameIpBlock, SubscriptionBlock } from './account-blocks'
import { SignupOriginBlock } from './signup-origin-block'
import { CheckoutsBlock } from './checkouts-block'
import { USERS_COPY as COPY } from './copy'
import { DETAIL_COPY } from './detail-copy'
import { DialogBoundary } from './dialog-boundary'
import { USER_TABS, type UserTab } from './dialog-url'
import { PaymentsBlock } from './payments-block'
import type { UserAdminActions } from './user-actions'
import { UserChannels } from './user-channels'
import { UserCodesRow } from './user-codes-row'
import type { UserJobsLoader } from './use-user-jobs'
import { UserJobsSection } from './user-jobs-section'
import { NoteBlock, UserOverview } from './user-overview'
import { LedgerTable } from './user-tables'

export const USER_TABS_PREFIX = 'user-detail'

type Props = {
  data: UserDetailData
  actions: UserAdminActions
  // T25 support; focusJobId is the job a lookup landed on, highlighted in the jobs table.
  // history: the user's 出图记录 read with filters and later pages.
  support: { stripeLive: boolean; jobActions: JobSupportActions; history: UserJobsLoader; focusJobId: string | null }
  // Another ledger page; null is the first.
  onCodesPage: (cursor: string | null) => void
  onLedgerPage: (cursor: string | null) => void
  tab: UserTab
  onTab: (tab: UserTab) => void
}

// The user detail dialog's body (T77; DESIGN §7.1 详情), one panel per tab: 概览, 出图记录,
// 积分流水, 付款与订阅, 渠道与企业, 其他. Every panel stays mounted (hidden when not shown), so
// the jobs filters and the ledger page survive a look at another tab.
export function UserDetailView({ data, actions, support, onLedgerPage, onCodesPage, tab, onTab }: Props) {
  const { user, jobs, extras } = data
  const panels: Record<UserTab, ReactNode> = {
    overview: <UserOverview data={data} onTab={onTab} />,
    jobs: <UserJobsSection userId={user.id} initial={jobs} load={support.history} actions={support.jobActions} highlight={support.focusJobId ?? undefined} />,
    ledger: <LedgerSection data={data} onPage={onLedgerPage} />,
    payments: (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <PaymentsBlock payments={extras.payments} stripeLive={support.stripeLive} />
        <CheckoutsBlock checkouts={extras.checkouts} />
        <SubscriptionBlock subscription={extras.subscription} />
      </div>
    ),
    channels: <UserChannels data={data} actions={actions} />,
    other: (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <UserCodesRow history={extras.codeHistory} onPage={onCodesPage} />
        <NoteBlock userId={user.id} identity={extras.identity} />
        <p className="text-sm">
          <span className="text-muted-foreground">{DETAIL_COPY.other.refusals}　</span>
          {COPY.refusalCount(extras.identityRefusals.total, extras.identityRefusals.last24h)}
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <SignupOriginBlock origin={extras.signupOrigin} signupIp={extras.signupIp} />
          <SameIpBlock signupIp={extras.signupIp} accounts={extras.sameIp} />
          <GraylumBlock link={extras.graylum} />
          <RequestsBlock requests={extras.requests} />
        </div>
      </div>
    ),
  }
  return (
    <>
      {USER_TABS.map((id) => (
        <DetailTabPanel key={id} id={id} active={tab === id} idPrefix={USER_TABS_PREFIX}>
          <DialogBoundary message={COPY.dialog.tabFailed}>{panels[id]}</DialogBoundary>
        </DetailTabPanel>
      ))}
    </>
  )
}

function LedgerSection({ data, onPage }: { data: UserDetailData; onPage: (cursor: string | null) => void }) {
  const { ledger } = data
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <h3 className="font-semibold">{COPY.detail.ledger}</h3>
      <LedgerTable entries={ledger.items} />
      <div className="flex gap-2">
        {data.ledgerPaged ? (
          <Button size="sm" variant="ghost" onClick={() => onPage(null)}>
            {COPY.detail.firstPage}
          </Button>
        ) : null}
        {ledger.nextCursor ? (
          <Button size="sm" variant="ghost" onClick={() => onPage(ledger.nextCursor)}>
            {COPY.detail.nextPage}
          </Button>
        ) : null}
      </div>
    </section>
  )
}
