import type { Page } from '../cursor'
import type { JobsPage } from '../jobs/repository'
import type { UserCheckouts } from '../orders/unfinished'
import type { UserIdentity } from './list-types'
import type { LedgerEntry, UserDetail } from './types'

// Shapes of the T25 user detail blocks (ARCHITECTURE §10「用户详情补全」). Money is in the
// currency's minor unit, as Stripe and payments store it.

export type UserPayment = {
  id: string
  createdAt: string
  productId: string
  channel: 'stripe' | 'waffo'
  providerId: string | null
  chargeId: string | null
  amountTotal: number
  amountTax: number
  amountRefunded: number
  currency: string
  method: string
  status: string
  // T71: credits taken back for this payment, and those already spent (「欠扣」).
  creditsClawedBack: number
  clawbackShortfall: number
}

export type UserSubscription = {
  // current_tier(): 'pro' | 'max' | … or null when the membership period is over.
  tier: string | null
  subscriptions: { id: string; productId: string; status: string; periodEnd: string; cancelAtPeriodEnd: boolean }[]
}

export type GraylumLink = { connected: boolean; linkedAt: string | null; revokedAt: string | null }

export type SameIpAccount = { id: string; createdAt: string; freeCredits: number; bannedAt: string | null }

// 「注册来源」 (Owner 2026-12-14): where the sign-up IP is (Vercel's edge geo, 2073) and where the
// browser first landed (1546), with its source key (signup-source.ts). Either is null when nothing
// was recorded: accounts before 2026-11-16 (first touch) or 2026-12-14 (place), and visitors who
// declined analytics cookies.
export type SignupGeo = { country: string | null; region: string | null; city: string | null }
export type SignupTouch = {
  key: string
  landingPath: string
  referrerHost: string | null
  // The footer-badge directory (footer_badges) the referrer belongs to, if any.
  backlink: { name: string; host: string } | null
  utm: { source: string | null; medium: string | null; campaign: string | null; term: string | null; content: string | null }
  // A real promoter's ?ref= slug; null for other ?ref= values.
  affiliateSlug: string | null
  shareTemplateId: string | null
  graylum: boolean
  landedAt: string
}
export type SignupOrigin = { geo: SignupGeo | null; touch: SignupTouch | null }

export type UserRequest = { id: string; createdAt: string; status: string; description: string; votes: number }

export type UserExtras = {
  codeHistory: Awaited<ReturnType<typeof import('./code-history').userCodeHistory>>
  signupIp: string | null
  signupOrigin: SignupOrigin | 'failed'
  payments: UserPayment[]
  // Checkouts the person opened (paid or not) and the 概览 payment summary; null when that read
  // failed (the rest of the dialog still shows).
  checkouts: UserCheckouts | null
  subscription: UserSubscription
  graylum: GraylumLink | null
  sameIp: SameIpAccount[]
  requests: UserRequest[]
  // Face-swap refusals (ARCHITECTURE §5.1a, T81): over the 90 days kept and the last 24 hours.
  identityRefusals: { total: number; last24h: number; flagged: boolean }
  // The admin's note, the affiliate status and the org seat, as the list row shows them; null
  // when that read failed (the dialog still opens).
  identity: UserIdentity | null
  // Unverified, from Waffo's payment page (user-identity contactEmail).
  contactEmail: string | null
}

export const DETAIL_ROWS = 10
// Same-IP accounts shown on the detail page; a bigger cluster belongs in 「可疑注册」.
export const SAME_IP_ROWS = 20

// Everything the user detail dialog shows (T77), as a server action hands it over.
export type UserDetailData = {
  user: UserDetail
  // The first page of the user's 出图记录 (newest first).
  jobs: JobsPage
  ledger: Page<LedgerEntry>
  // Whether `ledger` is a later page (the dialog offers a way back to the first).
  ledgerPaged: boolean
  extras: UserExtras
}
