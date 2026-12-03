// Band ① of the 工作台: what needs the Owner today. One pure assembler over plain counts, so the
// sidebar badges can later read the same list instead of counting on their own.
//
// A count is `undefined` when the item does not apply (its feature is off), `null` when its read
// failed, otherwise a number. Items at 0 are left out; a failed read stays visible so a broken
// count never looks like "nothing to do".

export type TodayKey =
  | 'promo-sheets'
  | 'tickets'
  | 'overdue-tickets'
  | 'inquiries'
  | 'disputes'
  | 'stuck-jobs'
  | 'org-payouts'
  | 'payouts'
  | 'requests'
  | 'gallery'
  | 'payment-issues'
  | 'dispute-links'

type Reading = number | null | undefined

export type TodayCounts = {
  promoSheets: Reading
  openTickets: Reading
  overdueTickets: Reading
  newInquiries: Reading
  disputesToAnswer: Reading
  /** The soonest Stripe deadline among disputes still to answer (ISO), when there is one. */
  nearestDisputeDue: string | null
  stuckJobs: Reading
  /** Statements waiting for the money, split the way the two lists are: enterprise, personal. */
  dueOrgPayouts: Reading
  duePayouts: Reading
  pendingRequests: Reading
  pendingGallery: Reading
  paymentIssues: Reading
  disputeLinkIssues: Reading
}

/** Nothing waiting anywhere: a base for building one case. */
export const QUIET_TODAY: TodayCounts = {
  promoSheets: 0, openTickets: 0, overdueTickets: 0, newInquiries: 0, disputesToAnswer: 0, nearestDisputeDue: null,
  stuckJobs: 0, dueOrgPayouts: 0, duePayouts: 0, pendingRequests: 0, pendingGallery: 0, paymentIssues: 0, disputeLinkIssues: 0,
}

export type TodayItem = {
  key: TodayKey
  href: `/admin${string}`
  /** null: the read failed; the count is unknown. */
  count: number | null
  /** Only on disputes: the nearest response deadline. */
  dueBy?: string
}

type Spec = { key: TodayKey; href: TodayItem['href']; read: (counts: TodayCounts) => Reading }

// Order is the order of urgency: a person waiting, then money, then queues. The overdue-ticket
// link opens the ticket list, which already sorts soonest-due first (there is no overdue-only filter).
const SPECS: readonly Spec[] = [
  { key: 'promo-sheets', href: '/admin/orgs?tab=promo&month=all&sheet=pending', read: (c) => c.promoSheets },
  { key: 'tickets', href: '/admin/tickets', read: (c) => c.openTickets },
  { key: 'overdue-tickets', href: '/admin/tickets', read: (c) => c.overdueTickets },
  { key: 'inquiries', href: '/admin/inquiries', read: (c) => c.newInquiries },
  { key: 'disputes', href: '/admin/disputes', read: (c) => c.disputesToAnswer },
  { key: 'stuck-jobs', href: '/admin/jobs', read: (c) => c.stuckJobs },
  { key: 'org-payouts', href: '/admin/orgs?tab=payouts&status=due', read: (c) => c.dueOrgPayouts },
  { key: 'payouts', href: '/admin/affiliates?tab=payouts&status=due', read: (c) => c.duePayouts },
  { key: 'requests', href: '/admin/requests', read: (c) => c.pendingRequests },
  { key: 'gallery', href: '/admin/gallery', read: (c) => c.pendingGallery },
  { key: 'payment-issues', href: '/admin/orders?attention=1', read: (c) => c.paymentIssues },
  { key: 'dispute-links', href: '/admin/disputes', read: (c) => c.disputeLinkIssues },
]

export function buildTodayItems(counts: TodayCounts): TodayItem[] {
  const items: TodayItem[] = []
  for (const spec of SPECS) {
    const count = spec.read(counts)
    if (count === undefined || count === 0) continue
    const item: TodayItem = { key: spec.key, href: spec.href, count }
    if (spec.key === 'disputes' && counts.nearestDisputeDue) item.dueBy = counts.nearestDisputeDue
    items.push(item)
  }
  return items
}

/** Everything waiting on a person (failed reads count as nothing): the number a badge can show. */
export function todayTotal(items: readonly TodayItem[]): number {
  return items.reduce((sum, item) => sum + (item.count ?? 0), 0)
}

/** One item's count, for a sidebar badge that sits on one entry. */
export function todayCount(items: readonly TodayItem[], key: TodayKey): number {
  return items.find((item) => item.key === key)?.count ?? 0
}
