import type { OrgListItem, OrgRow } from './types'

// The two org balances side by side (ARCHITECTURE §6.5 企业积分池 / 企业推广积分池, migration 1890):
// paid credits never expire; promotion credits expire at promo_expires_at, and the daily expiry pass
// zeroes the pool a little after that, so for a while a past-due pool still shows a balance.

export type PromoPoolState = { kind: 'none' } | { kind: 'live'; expiresAt: string } | { kind: 'overdue'; expiresAt: string }

export function promoPoolState(org: Pick<OrgRow, 'promoPoolCredits' | 'promoExpiresAt'>, now: Date): PromoPoolState {
  if (!org.promoExpiresAt) return { kind: 'none' }
  if (Date.parse(org.promoExpiresAt) > now.getTime()) return { kind: 'live', expiresAt: org.promoExpiresAt }
  return org.promoPoolCredits > 0 ? { kind: 'overdue', expiresAt: org.promoExpiresAt } : { kind: 'none' }
}

export const ORG_SORTS = ['created', 'paid', 'promo'] as const
export type OrgSort = (typeof ORG_SORTS)[number]

export function parseOrgSort(value: unknown): OrgSort {
  return ORG_SORTS.find((s) => s === value) ?? 'created'
}

// The list is at most 500 rows already read newest first, so sorting by a balance happens here
// rather than adding an index for an admin-only order. Ties keep the newest-first order.
export function sortOrgs(orgs: OrgListItem[], sort: OrgSort): OrgListItem[] {
  if (sort === 'created') return orgs
  const key = sort === 'paid' ? (o: OrgListItem) => o.poolCredits : (o: OrgListItem) => o.promoPoolCredits
  return orgs.map((o, i) => ({ o, i })).sort((a, b) => key(b.o) - key(a.o) || a.i - b.i).map(({ o }) => o)
}
