import type { ReactNode } from 'react'
import { AdminPage } from '@/core/admin'
import { COPY } from './copy'
import { FeesView } from './payment-fees-view'
import { CommissionsView, PayoutsView } from './financial-view'
import { MembersView, type ViewProps } from './members-view'
import { OverviewView, ErrorsView, AttributionView, SettingsView } from './overview-view'
import { LinkTo } from './parts'
import { tabs } from './query'

// master: the program's on/off switch, shown above the tabs.
type Props = ViewProps & { actor: string; master?: ReactNode }
// `promo` is still a tab value so old links parse, but its page is 企业客户 › 月度发放单 now
// (Owner 2026-12-03): the route redirects there before this view renders.
type Tab = Exclude<Props['filters']['tab'], 'promo'>
const SHOWN = tabs.filter((tab): tab is Tab => tab !== 'promo')
const VIEWS: Record<Tab, (props: Props) => ReactNode> = {
  overview: (p) => <OverviewView {...p} />,
  applications: (p) => <MembersView {...p} />,
  affiliates: (p) => <MembersView {...p} />,
  commissions: (p) => <CommissionsView {...p} />,
  payouts: (p) => <PayoutsView {...p} />,
  attribution: (p) => <AttributionView {...p} />,
  settings: (p) => <SettingsView {...p} />,
  fees: (p) => <FeesView {...p} />,
  errors: (p) => <ErrorsView {...p} />,
}
export function AffiliateAdminView(props: Props) {
  const current = props.filters.tab
  return (
    <AdminPage title={COPY.title}>
      {props.master}
      <nav aria-label={COPY.title} className="flex flex-wrap gap-x-5 gap-y-3 border-b pb-3 text-sm">
        {SHOWN.map((tab) =>
          tab === current ? (
            <strong key={tab} aria-current="page">
              {COPY[tab]}
            </strong>
          ) : (
            <LinkTo key={tab} filters={{ tab }}>
              {COPY[tab]}
            </LinkTo>
          ),
        )}
      </nav>
      {current === 'promo' ? null : VIEWS[current](props)}
    </AdminPage>
  )
}
