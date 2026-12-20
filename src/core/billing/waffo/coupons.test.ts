import { beforeEach, expect, it, vi } from 'vitest'

import type { WaffoCouponApi } from './client'
import { couponName, discountedPeriods, ensureWaffoCoupon, resetWaffoCouponCache, waffoCouponTerms } from './coupons'

const CODE = '5b1d4e7a-9c3f-4d6b-8e1a-4c700f8e2a9c'
const STORE = { storeId: 'STO_test', merchantId: 'MER_test' }
const coupon = (over: Record<string, unknown> = {}) => ({
  id: 'CPN_abc', name: `sv:${CODE}:20:once`, status: 'active', discountType: 'percentage', percentOff: 20,
  duration: 'once', durationInPeriods: null, productIds: [], redeemBy: null, ...over,
})

beforeEach(() => resetWaffoCouponCache())

it('maps code terms to Waffo billing periods as Stripe bills months', () => {
  const monthly = { interval: 'month' } as const
  const yearly = { interval: 'year' } as const
  const repeating = { percent: 20, duration: 'repeating', months: 3 } as const
  expect(waffoCouponTerms(repeating, monthly, true)).toEqual({ percent: 20, duration: 'repeating', periods: 3 })
  expect(waffoCouponTerms(repeating, yearly, true)).toEqual({ percent: 20, duration: 'repeating', periods: 1 })
  expect(waffoCouponTerms({ ...repeating, months: 13 }, yearly, true)).toEqual({ percent: 20, duration: 'repeating', periods: 2 })
  // A one-time order (Alipay, packs) is discounted once whatever the code says.
  expect(waffoCouponTerms({ percent: 20, duration: 'forever', months: null }, monthly, false)).toEqual({ percent: 20, duration: 'once', periods: null })
  expect(waffoCouponTerms({ percent: 20, duration: 'forever', months: null }, monthly, true)).toEqual({ percent: 20, duration: 'forever', periods: null })
  expect(discountedPeriods({ percent: 20, duration: 'repeating', periods: 3 })).toBe('3')
  expect(discountedPeriods({ percent: 20, duration: 'once', periods: null })).toBe('1')
  expect(discountedPeriods({ percent: 20, duration: 'forever', periods: null })).toBe('forever')
  expect(couponName(CODE, { percent: 20, duration: 'repeating', periods: 3 }).length).toBeLessThanOrEqual(64)
})

it('reuses a matching coupon found by name and remembers it', async () => {
  const api = { findCoupons: vi.fn(async () => ({ coupons: [coupon()] })), createCoupon: vi.fn() }
  const terms = { percent: 20, duration: 'once', periods: null } as const
  expect(await ensureWaffoCoupon(api, STORE, CODE, terms)).toBe('CPN_abc')
  expect(await ensureWaffoCoupon(api, STORE, CODE, terms)).toBe('CPN_abc')
  expect(api.findCoupons).toHaveBeenCalledExactlyOnceWith('STO_test', `sv:${CODE}:20:once`)
  expect(api.createCoupon).not.toHaveBeenCalled()
})

it('creates a store-wide coupon without expiry under one idempotency key, ignoring look-alikes', async () => {
  const lookAlike = coupon({ id: 'CPN_bad', percentOff: 30 })
  const made = coupon({ id: 'CPN_new', name: `sv:${CODE}:20:repeating:3`, duration: 'repeating', durationInPeriods: 3 })
  const api = { findCoupons: vi.fn(async () => ({ coupons: [lookAlike] })), createCoupon: vi.fn<WaffoCouponApi['createCoupon']>(async () => ({ coupon: made })) }
  const terms = { percent: 20, duration: 'repeating', periods: 3 } as const
  expect(await ensureWaffoCoupon(api, STORE, CODE, terms)).toBe('CPN_new')
  const [payload, key] = api.createCoupon.mock.calls[0]!
  expect(payload).toEqual({ storeId: 'STO_test', name: `sv:${CODE}:20:repeating:3`, discount: { type: 'percentage', percentOff: 20 }, duration: 'repeating', durationInPeriods: 3 })
  expect(key).toMatch(/^MER_test-sv-coupon-[0-9a-f]{32}$/)
})

it('refuses a created coupon that does not say what was asked', async () => {
  const api = { findCoupons: vi.fn(async () => ({ coupons: [] })), createCoupon: vi.fn(async () => ({ coupon: coupon({ redeemBy: '2027-01-01T00:00:00.000Z' }) })) }
  await expect(ensureWaffoCoupon(api, STORE, CODE, { percent: 20, duration: 'once', periods: null })).rejects.toThrow('unexpected coupon')
})
