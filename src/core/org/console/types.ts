import type { PaymentKind } from '../payment-labels'
import type { MemberStats, StatsTotals } from '../stats'

// What the account centre shows about an enterprise org (ARCHITECTURE §6.5, card E4). Plain data:
// the pages read it on the server and hand it to the client components.

export type OrgStatus = 'active' | 'suspended'

export type ConsolePackage = { id: string; name: string; priceUsdCents: number; credits: number }

export type ConsoleMember = {
  userId: string
  // Email, or the masked phone of a phone-only account; read live from Auth.
  account: string | null
  role: 'owner' | 'member'
  monthlyAllowance: number
  heldCredits: number
  // Whether that allowance is the org default (no personal setting); the number above is the
  // allowance in force either way (migration 1899).
  paidFollowsDefault: boolean
  // Follows the default only because nothing was ever set (or 0 was stored before 1899): such a
  // member starts receiving a new default (the save confirm counts them).
  paidUnset: boolean
  // The promotion side (2055–2057): every member spends from the shared promotion pool; promoLimit
  // is the monthly cap in force (null: no cap), promoLimitCustom whether it is the member's own
  // rather than the org default, promoUsed what they spent of the pool this promotion month (null:
  // unread).
  promoLimit: number | null
  promoLimitCustom: boolean
  promoUsed: number | null
  // Level-1 customers this member brought (profiles.referred_member).
  customers: number
  joinedAt: string
}

// Where an enterprise pays (offline bank transfer): the enabled groups from the admin-managed
// configuration (getOrgPaymentAccounts). Labels are picked by the page from the shared label
// tables, so only the group kind and its values travel. null: the read failed.
export type PaymentAccountGroup = { kind: PaymentKind; details: Record<string, string> }

export type OwnerConsole = {
  kind: 'owner'
  org: {
    id: string; name: string; refCode: string; status: OrgStatus; poolCredits: number; affiliateEnabled: boolean; affiliateLevels: 1 | 2
    // The promotion pool (channel partner grants): balance and when it expires (null: nothing live).
    promoPoolCredits: number; promoExpiresAt: string | null
    // The default monthly paid allowance, and the default monthly promotion cap (null: no cap),
    // for members without a personal setting.
    defaultPaidAllowance: number; defaultPromoLimit: number | null
  }
  inviteToken: string
  members: ConsoleMember[]
  memberTotal: number
  packages: ConsolePackage[]
  // The owner's own paid credits that are not the org's share: what a deposit may take.
  depositable: number
  paymentAccounts: PaymentAccountGroup[] | null
  // This UTC month's movements of both pools (org_pool_month); null when it could not be read.
  poolMonth: PoolMonthView | null
}

// What came into each pool this month, went out to members, came back and (promotion) expired.
export type PoolMonthView = {
  period: string
  // clawedBack: credits taken back from the pool this month for refunds and disputes of
  // purchases that went to it (2033); restored: given back to it for disputes won this month
  // (whenever the clawback was). Both non-negative, shown as separate rows.
  paid: { in: number; allocated: number; reclaimed: number; clawedBack: number; restored: number }
  promo: { granted: number; allocated: number; reclaimed: number; expired: number; held: number }
}

// One level of a staff member's own customers: how many they have in all, and this UTC month's
// new sign-ups, paying customers and their spend (USD cents, pre-tax, net of refunds; E5).
export type StaffLevel = { customers: number; signups: number; paying: number; paidCents: number }

export type StaffCard = {
  kind: 'member'
  orgName: string
  status: OrgStatus
  monthlyAllowance: number
  // Credits the org gave this member since the start of the UTC month (monthly top-up and hand allocations).
  allocatedThisMonth: number
  // The org's share of the member's balance that is still unspent.
  heldCredits: number
  // The org's shared promotion pool as this member may spend it (watermarked, expires at month end):
  // usable now (within their cap), their monthly cap (null: none) and what they used of it this
  // promotion month. null when unread or the org is suspended.
  promo: { usable: number; limit: number | null; used: number } | null
  customers: number
  // Whether the org runs the enterprise affiliate program: without it (a workspace bought only as a
  // production tool) the member gets no promotion link, customers or promotion credits.
  withAffiliate: boolean
  // Whether the org has level 2 on (the card shows the level-2 line only then).
  withLevel2: boolean
  // 'YYYY-MM' (UTC) the figures below are for; performance is null when they could not be read.
  period: string
  performance: { l1: StaffLevel; l2: StaffLevel } | null
}

// The owner's month (card E5): one row per member with what they were given, used and brought,
// and the totals. Customer spend is USD cents, pre-tax and net of refunds (see org_member_stats).
export type ReportRow = Pick<MemberStats, 'userId' | 'role' | 'status' | 'allocated' | 'used' | 'l1' | 'l2'> & { account: string | null }
export type OwnerReport = {
  period: string
  // The months the picker may go to; null at either end of the range.
  previous: string | null
  next: string | null
  withAffiliate: boolean
  withLevel2: boolean
  rows: ReportRow[]
  totals: StatsTotals
}

export type OrgView = { kind: 'none' } | OwnerConsole | StaffCard

// Why a console action did not apply. The client turns each into words (app.org.errors).
export const CONSOLE_ERRORS = [
  'NOT_OWNER',
  'SUSPENDED',
  'POOL_INSUFFICIENT',
  'CREDITS_INSUFFICIENT',
  'MEMBER_NOT_FOUND',
  'OWNER_CANNOT_LEAVE',
  'INVITE_INVALID',
  'ALREADY_IN_ORG',
  'PERSONAL_AFFILIATE',
  'PERSONAL_AFFILIATE_UNSETTLED',
  'BANNED',
  'INVALID',
  'CONFLICT',
  'FAILED',
] as const
export type ConsoleError = (typeof CONSOLE_ERRORS)[number]

export type ConsoleResult<T = Record<never, never>> = ({ ok: true } & T) | { ok: false; error: ConsoleError }
