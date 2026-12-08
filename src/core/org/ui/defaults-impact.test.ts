import { describe, expect, it, vi } from 'vitest'

vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k, useFormatter: () => ({ number: String }) }))

const { defaultsImpact } = await import('./defaults-panel')

const member = (paidFollows: boolean, limitCustom: boolean, unset: boolean) => ({
  userId: crypto.randomUUID(), account: null, role: 'member' as const, monthlyAllowance: 0, heldCredits: 0,
  paidFollowsDefault: paidFollows, paidUnset: unset, promoLimit: null, promoLimitCustom: limitCustom, promoUsed: 0, customers: 0, joinedAt: '2026-11-01T00:00:00Z',
})

describe('defaultsImpact (the 保存默认 confirm)', () => {
  const data = { org: { promoPoolCredits: 1200 }, members: [member(true, false, true), member(true, false, false), member(false, true, false)] } as never
  it('counts who follows the changed paid default and who starts from 0', () => {
    expect(defaultsImpact(data, { paid: 200 })).toEqual({ paid: { followers: 2, unset: 1 }, limit: null })
  })
  it('counts the members a new default cap reaches (no personal cap), for a cap and for "no cap"', () => {
    expect(defaultsImpact(data, { limit: 500 })).toEqual({ paid: null, limit: { followers: 2 } })
    expect(defaultsImpact(data, { limit: null }).limit).toEqual({ followers: 2 })
  })
})
