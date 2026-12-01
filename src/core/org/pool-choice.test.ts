import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/core/logger', () => ({ logger: { warn: vi.fn() } }))

const { idleSeatBalanceOf, offerOf } = await import('./pool-choice')
const { chargePool, creditsNeeded, defaultTier, orgBalance, tierPool } = await import('@/core/billing/pools')
const { choiceInput } = await import('@/core/jobs/run-generation')
const { generateBodySchema, toGenerationRequest } = await import('@/core/jobs/generation-request')

const now = new Date('2026-11-21T10:00:00Z')
const live = { orgs: { promo_expires_at: '2026-12-01T00:00:00Z' } }

// 在职成员只用企业积分、出图时自选 (ARCHITECTURE §6.5), mirroring _reserve_pool.
describe('offerOf', () => {
  it("gives an active member the org's shares only, and the remembered choice", () => {
    expect(offerOf({ held_credits: 100, held_promo_credits: 40, ...live }, { credits: 120, free_credits: 60, org_pool_choice: 'promo' }, now))
      .toEqual({ paid: 100, promo: 40, last: 'promo' })
    expect(offerOf({ held_credits: 1, held_promo_credits: 1, ...live }, { credits: 1, free_credits: 1, org_pool_choice: null }, now)).toMatchObject({ last: 'paid' })
  })
  it('counts no promotion share once the month is over, and caps each share at the balance', () => {
    expect(offerOf({ held_credits: 100, held_promo_credits: 40, orgs: { promo_expires_at: '2026-11-01T00:00:00Z' } }, { credits: 100, free_credits: 40, org_pool_choice: null }, now)).toMatchObject({ promo: 0 })
    expect(offerOf({ held_credits: 100, held_promo_credits: 40, orgs: { promo_expires_at: null } }, { credits: 100, free_credits: 40, org_pool_choice: null }, now)).toMatchObject({ promo: 0 })
    expect(offerOf({ held_credits: 100, held_promo_credits: 40, ...live }, { credits: 30, free_credits: 10, org_pool_choice: null }, now)).toMatchObject({ paid: 30, promo: 10 })
  })
  it('spends the promotion share as the free pool and the paid share as the paid pool', () => {
    expect(orgBalance({ paid: 3, promo: 4, last: 'paid' })).toEqual({ paid: 3, free: 4 })
  })
})

// The tier decides the pool (Owner 2026-11-23, 1996), mirroring _reserve_pool_for_tier.
describe('tier pools', () => {
  it('pays 1K from the free pool only and 2K / 4K from the paid pool only, never the other one', () => {
    expect([tierPool('1k'), tierPool('2k'), tierPool('4k')]).toEqual(['free', 'paid', 'paid'])
    expect(chargePool({ paid: 100, free: 0 }, 10, '1k')).toBeNull()
    expect(chargePool({ paid: 0, free: 100 }, 10, '2k')).toBeNull()
    expect(chargePool({ paid: 0, free: 10 }, 10, '1k')).toBe('free')
    expect(chargePool({ paid: 10, free: 0 }, 10, '4k')).toBe('paid')
  })
  it('counts only paid credits still to buy, and none for 1K (buying never pays it)', () => {
    expect(creditsNeeded({ paid: 3, free: 100 }, 10, '2k')).toBe(7)
    expect(creditsNeeded({ paid: 30, free: 0 }, 10, '2k')).toBe(0)
    expect(creditsNeeded({ paid: 0, free: 0 }, 10, '1k')).toBe(0)
  })
  it('starts on 2K when paid credits cover it, else 1K when free credits do, else nothing', () => {
    const costs = { '1k': 10, '2k': 10, '4k': 20 }
    const all = ['1k', '2k', '4k'] as const
    expect(defaultTier({ paid: 10, free: 100 }, costs, all)).toBe('2k')
    expect(defaultTier({ paid: 9, free: 10 }, costs, all)).toBe('1k')
    expect(defaultTier({ paid: 9, free: 9 }, costs, all)).toBeNull()
    expect(defaultTier({ paid: 100, free: 100 }, costs, ['1k', '4k'] as const)).toBe('1k') // 2K not offered
  })
})

describe('pool_choice on the request', () => {
  const body = (extra: object) => generateBodySchema.parse({ template_id: 't', ...extra })
  // A batch cell also carries the 2051 marker, so reserve_batch_cell applies the batch rule.
  it('passes a choice for every web job, batch cells included (2042), and marks batch cells (2051)', () => {
    const req = toGenerationRequest('u', body({ pool_choice: 'promo' }))
    expect(choiceInput(req)).toEqual({ pool_choice: 'promo' })
    expect(choiceInput(toGenerationRequest('u', body({ pool_choice: 'free', batch_size: 3 })))).toEqual({ pool_choice: 'free', pool_rule: '2051' })
    // A cell whose pool runGeneration took from an old page (cell-pool.ts) may mix pools, as 2036 did.
    expect(choiceInput({ ...toGenerationRequest('u', body({ batch_size: 3 })), poolChoice: 'promo', poolFromOldPage: true })).toEqual({ pool_choice: 'promo', pool_rule: '2051-old' })
    expect(choiceInput({ ...req, source: 'graylum' })).toEqual({})
    expect(choiceInput(toGenerationRequest('u', body({})))).toEqual({})
  })
  it('rejects an unknown choice', () => {
    expect(generateBodySchema.safeParse({ template_id: 't', pool_choice: 'gift' }).success).toBe(false)
  })
})

describe('spendableBalance', () => {
  const db = (seat: unknown, profile: unknown) => {
    const chain = (data: unknown) => { const c = { select: () => c, eq: () => c, maybeSingle: async () => ({ data, error: null }) }; return c }
    return { from: (table: string) => chain(table === 'org_members' ? seat : profile) } as never
  }
  it("shows an active member their org shares, and anyone else their own balance", async () => {
    const { spendableBalance } = await import('./pool-choice')
    const seat = { held_credits: 30, held_promo_credits: 70, orgs: { promo_expires_at: '2999-01-01T00:00:00Z' } }
    const profile = { credits: 500, free_credits: 80, org_pool_choice: null }
    expect(await spendableBalance(db(seat, profile), 'u', { paid: 500, free: 80 })).toEqual({ paid: 30, free: 70 })
    expect(await spendableBalance(db(null, profile), 'u', { paid: 500, free: 80 })).toEqual({ paid: 500, free: 80 })
  })
  // 2034: with the workspace off the seat is not read as org-only; the database picks who pays.
  it('reads only seats of an org whose workspace is on', async () => {
    const { readPoolChoiceOffer } = await import('./pool-choice')
    const filters: unknown[][] = []
    const chain = (data: unknown) => { const c = { select: () => c, eq: (...args: unknown[]) => { filters.push(args); return c }, maybeSingle: async () => ({ data, error: null }) }; return c }
    await readPoolChoiceOffer({ from: () => chain(null) } as never, 'u')
    expect(filters).toContainEqual(['orgs.status', 'active'])
  })
})

describe('a seat of an org whose workspace is off (2034, 总控 2026-11-29)', () => {
  const now = new Date('2026-11-29T00:00:00Z')
  const seatOf = (held: number, promo: number, expires: string | null = '2026-12-01T00:00:00Z') =>
    ({ held_credits: held, held_promo_credits: promo, orgs: { promo_expires_at: expires } })
  it('counts per kind whichever of the org share or the member’s own credits can pay a whole job', () => {
    // 30 paid of which 20 the org's: the org pays up to 20, the member up to 10 → 20.
    expect(idleSeatBalanceOf(seatOf(20, 5), { paid: 30, free: 50 }, now)).toEqual({ paid: 20, free: 45 })
    expect(idleSeatBalanceOf(seatOf(5, 40), { paid: 30, free: 50 }, now)).toEqual({ paid: 25, free: 40 })
    // The promotion share only while its month is live.
    expect(idleSeatBalanceOf(seatOf(0, 40, '2026-11-01T00:00:00Z'), { paid: 0, free: 50 }, now)).toEqual({ paid: 0, free: 10 })
  })
})
