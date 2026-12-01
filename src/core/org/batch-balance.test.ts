import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/core/logger', () => ({ logger: { warn: vi.fn() } }))

const { batchBalanceOf } = await import('./pool-choice')

// What a batch can spend (Owner 2026-12-01, migration 2051): never personal free credits.
describe('batchBalanceOf', () => {
  const now = new Date('2026-12-01T00:00:00Z')
  const live = '2026-12-31T23:59:59Z'
  const seat = (status: string, held: number, promo: number, expires: string | null = live) =>
    ({ held_credits: held, held_promo_credits: promo, orgs: { status, promo_expires_at: expires } })
  it('gives a personal account its paid credits and no free pool', () => {
    expect(batchBalanceOf(null, { paid: 30, free: 500 }, now)).toEqual({ balance: { paid: 30, free: 0 }, member: false })
  })
  it('gives an active member the org shares only', () => {
    expect(batchBalanceOf(seat('active', 40, 25), { paid: 40, free: 25 }, now)).toEqual({ balance: { paid: 40, free: 25 }, member: true })
    // The promotion month is over: no free pool.
    expect(batchBalanceOf(seat('active', 40, 25, '2026-11-30T23:59:59Z'), { paid: 40, free: 25 }, now).balance.free).toBe(0)
  })
  it('gives a seat whose workspace is off the larger paid amount, and the promotion share alone', () => {
    // 40 org paid + 70 own paid; 25 org promotion + 300 own free (never spent by a batch).
    expect(batchBalanceOf(seat('suspended', 40, 25), { paid: 110, free: 325 }, now)).toEqual({ balance: { paid: 70, free: 25 }, member: true })
  })
})
