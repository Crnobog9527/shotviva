import { describe, expect, it } from 'vitest'

import { parseOrgSort, promoPoolState, sortOrgs } from './pools'
import type { OrgListItem } from './types'

const now = new Date('2026-12-10T00:00:00Z')

describe('promoPoolState', () => {
  it('is none without a live promotion month', () => {
    expect(promoPoolState({ promoPoolCredits: 0, promoExpiresAt: null }, now)).toEqual({ kind: 'none' })
  })
  it('is live before the expiry', () => {
    expect(promoPoolState({ promoPoolCredits: 500, promoExpiresAt: '2027-01-01T00:00:00Z' }, now).kind).toBe('live')
  })
  it('is overdue past the expiry while the pool still holds credits, none once zeroed', () => {
    expect(promoPoolState({ promoPoolCredits: 500, promoExpiresAt: '2026-12-01T00:00:00Z' }, now).kind).toBe('overdue')
    expect(promoPoolState({ promoPoolCredits: 0, promoExpiresAt: '2026-12-01T00:00:00Z' }, now).kind).toBe('none')
  })
})

describe('sortOrgs', () => {
  const org = (id: string, paid: number, promo: number) => ({ id, poolCredits: paid, promoPoolCredits: promo }) as OrgListItem
  const list = [org('a', 10, 0), org('b', 40, 7), org('c', 40, 900)]
  it('keeps the newest-first order by default', () => {
    expect(sortOrgs(list, 'created').map((o) => o.id)).toEqual(['a', 'b', 'c'])
  })
  it('sorts by the paid pool, most first, ties in list order', () => {
    expect(sortOrgs(list, 'paid').map((o) => o.id)).toEqual(['b', 'c', 'a'])
  })
  it('sorts by the promotion pool, most first', () => {
    expect(sortOrgs(list, 'promo').map((o) => o.id)).toEqual(['c', 'b', 'a'])
  })
  it('falls back to created for anything unknown', () => {
    expect(parseOrgSort('paid')).toBe('paid')
    expect(parseOrgSort(['promo'])).toBe('created')
    expect(parseOrgSort(undefined)).toBe('created')
  })
})
