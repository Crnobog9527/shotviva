import type { UserDetailData } from '../users/detail-types'
import type { UserTab } from './dialog-url'

// What on this account waits for the admin, shown on 概览 with a jump to the tab that has the
// details. Only facts the dialog already read; no rule of its own decides anything.
export type OverviewFlag =
  | { kind: 'shortfall' | 'disputed'; count: number; tab: UserTab }
  | { kind: 'refusals'; count: number; tab: UserTab }
  | { kind: 'blockedInvite'; tab: UserTab }

export function overviewFlags({ extras }: Pick<UserDetailData, 'extras'>): OverviewFlag[] {
  const flags: OverviewFlag[] = []
  const shortfall = extras.payments.filter((payment) => payment.clawbackShortfall > 0).length
  if (shortfall > 0) flags.push({ kind: 'shortfall', count: shortfall, tab: 'payments' })
  const disputed = extras.payments.filter((payment) => payment.status === 'disputed').length
  if (disputed > 0) flags.push({ kind: 'disputed', count: disputed, tab: 'payments' })
  if (extras.identityRefusals.flagged) flags.push({ kind: 'refusals', count: extras.identityRefusals.last24h, tab: 'other' })
  if (extras.codeHistory.blockedInvite) flags.push({ kind: 'blockedInvite', tab: 'other' })
  return flags
}
