import { beforeEach, expect, it, vi } from 'vitest'

import type { ProductId } from '../../config'
import { PRODUCT_IDS } from '../../config'
import { TEST_PRODUCTS } from '../stripe/test-products'
import { MEMBERSHIP_PRODUCT_IDS, type MembershipProductId } from '../../waffo-env'
import { createWaffoCheckout, type WaffoCheckoutDeps } from './checkout'
import { WaffoHttpError, type WaffoSessionRequest } from './client'
import { resetWaffoCouponCache } from './coupons'
import { capDiscountSession } from './checkout-discount'

const USER = '00000000-0000-4000-8000-000000000001'
const CODE = '5b1d4e7a-9c3f-4d6b-8e1a-4c700f8e2a9c'
const TOKEN = '6f0e9b5c-1d2a-4b3c-8d4e-5f6a7b8c9d0e'
const SESSION = { sessionId: 'cs_1', checkoutUrl: 'https://pancake.waffo.ai/store/s/checkout/cs_1', expiresAt: '2026-12-20T08:00:00.000Z' }

const ids = (prefix: string, list: readonly string[]) => Object.fromEntries(list.map(id => [id, `PROD_${prefix}${id.replace('_', '')}`]))

function harness(terms: { duration: string; months: number | null } = { duration: 'repeating', months: 3 }) {
  const now = Math.floor(Date.now() / 1000)
  const rpc = vi.fn(async (fn: string) => {
    if (fn === 'reserve_checkout_discount') return { data: { status: 'reserved', code_id: CODE, code: 'SPRING', percent: 25, stripe_coupon_id: 'sv_x', prepared: false, ...terms }, error: null }
    if (fn === 'prepare_checkout_discount') return { data: { status: 'prepared', expires_at: now + 1805 }, error: null }
    return { data: true, error: null }
  })
  const create = vi.fn<(request: WaffoSessionRequest) => Promise<unknown>>(async () => SESSION)
  const coupons = { findCoupons: vi.fn(async () => ({ coupons: [] })), createCoupon: vi.fn(async (payload: Record<string, unknown>) => ({ coupon: {
    id: 'CPN_spring', name: payload.name, status: 'active', discountType: 'percentage', percentOff: 25, duration: payload.duration,
    durationInPeriods: payload.durationInPeriods ?? null, productIds: [], redeemBy: null } })) }
  const deps: WaffoCheckoutDeps = {
    waffo: { createCheckoutSession: create }, products: TEST_PRODUCTS,
    productIds: ids('', PRODUCT_IDS) as Record<ProductId, string>, subscriptionProductIds: ids('sub', MEMBERSHIP_PRODUCT_IDS) as Record<MembershipProductId, string>,
    origin: 'https://shotviva.test', returnToHosts: [], trackStart: vi.fn(), newOrderRef: () => TOKEN,
    discount: { codes: { rpc }, coupons, store: { storeId: 'STO_test', merchantId: 'MER_test' } },
  }
  return { deps, rpc, create, coupons }
}

const quote = { cents: 1990, credits: 2000, memberTier: null }
const input = (method: 'card' | 'alipay') => ({
  userId: USER, quote, selectedCode: { code: 'SPRING', percent: 25 },
  body: { product_id: 'starter_monthly' as const, method, locale: 'en' as const, pricing_version: 'v2' as const, expected_price_cents: 1493, expected_code: 'SPRING' },
})

beforeEach(() => resetWaffoCouponCache())

it('locks our coupon on a card subscription with the code and its periods in the metadata', async () => {
  const { deps, rpc, create, coupons } = harness()
  await createWaffoCheckout(deps, input('card'))
  expect(rpc).toHaveBeenCalledWith('reserve_checkout_discount', { p_user: USER, p_product_id: 'starter_monthly', p_token: TOKEN })
  const sent = create.mock.calls[0]![0]
  expect(sent).toMatchObject({ couponId: 'CPN_spring', priceSnapshot: { amount: '19.90' }, productId: 'PROD_substartermonthly',
    metadata: { code_id: CODE, code: 'SPRING', discount_percent: '25', discount_periods: '3', quoted_net_cents: '1493', checkout_token: TOKEN,
      discount_hold_until: expect.stringMatching(/^\d+$/) } })
  expect(sent).not.toHaveProperty('allowPromotionCodes')
  expect(sent.expiresInSeconds).toBeLessThanOrEqual(1790)
  expect(coupons.createCoupon.mock.calls[0]![0]).toMatchObject({ duration: 'repeating', durationInPeriods: 3 })
  expect(deps.trackStart).toHaveBeenCalledWith(USER, expect.objectContaining({ code: 'SPRING', discount_percent: 25 }), 'en', TOKEN)
})

it('uses the once coupon for an Alipay period, which Waffo discounts once', async () => {
  const { deps, create, coupons } = harness()
  await createWaffoCheckout(deps, input('alipay'))
  expect(coupons.createCoupon.mock.calls[0]![0]).toMatchObject({ duration: 'once' })
  expect(create.mock.calls[0]![0].metadata).toMatchObject({ discount_periods: '1' })
})

it('frees the code when Waffo refuses the session, and refuses a code it cannot price', async () => {
  const { deps, rpc, create } = harness()
  create.mockRejectedValueOnce(new WaffoHttpError('create-session', 503))
  await expect(createWaffoCheckout(deps, input('card'))).rejects.toThrow()
  expect(rpc).not.toHaveBeenCalledWith('release_checkout_discount', expect.anything())
  create.mockRejectedValueOnce(new WaffoHttpError('create-session', 409))
  await expect(createWaffoCheckout(deps, input('card'))).rejects.toThrow()
  expect(rpc).toHaveBeenCalledWith('release_checkout_discount', { p_user: USER, p_token: TOKEN })
  await expect(createWaffoCheckout({ ...deps, discount: undefined }, input('card'))).rejects.toMatchObject({ code: 'CODE_CHECKOUT_OFFER_CHANGED' })
})

it('frees the code when the coupon cannot be found or made', async () => {
  const { deps, rpc, create, coupons } = harness()
  coupons.findCoupons.mockRejectedValueOnce(new WaffoHttpError('coupons', 503))
  await expect(createWaffoCheckout(deps, input('card'))).rejects.toThrow()
  expect(rpc).toHaveBeenCalledWith('release_checkout_discount', { p_user: USER, p_token: TOKEN })
  expect(create).not.toHaveBeenCalled()
})

it('shortens a saved discounted request to the hold that is left, and refuses one too close to it', () => {
  const saved = { couponId: 'CPN_x', expiresInSeconds: 1790, metadata: { discount_hold_until: '10000' } } as unknown as WaffoSessionRequest
  expect(capDiscountSession(saved, 10000 - 1805).expiresInSeconds).toBe(1790)
  expect(capDiscountSession(saved, 10000 - 615).expiresInSeconds).toBe(600)
  expect(() => capDiscountSession(saved, 10000 - 70)).toThrow('expired')
  expect(() => capDiscountSession({ ...saved, metadata: {} } as unknown as WaffoSessionRequest)).toThrow('hold')
  const plain = { expiresInSeconds: 1800, metadata: {} } as unknown as WaffoSessionRequest
  expect(capDiscountSession(plain)).toBe(plain)
})

it('sizes every prefill fallback send to the hold left at that moment', async () => {
  const { deps, create } = harness()
  vi.useFakeTimers({ now: Date.now() })
  try {
    create.mockImplementationOnce(async () => { vi.advanceTimersByTime(18_000); throw new WaffoHttpError('create-session', 422) })
    await createWaffoCheckout(deps, { ...input('card'), buyerEmail: 'buyer@example.com' })
    const [first, second] = create.mock.calls.map(([request]) => request.expiresInSeconds)
    expect(second).toBeLessThanOrEqual(first! - 18)
  } finally { vi.useRealTimers() }
})
