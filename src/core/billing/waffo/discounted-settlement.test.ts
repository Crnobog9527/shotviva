import { expect, it, vi } from 'vitest'

import { quoteMetadata } from '../checkout-price'
import { testProduct } from '../stripe/test-products'
import { USER } from '../stripe/test-checkout'
import { fulfilWaffoOrder } from './fulfil'

vi.mock('../../alerts', () => ({ notifyOwner: vi.fn() }))

// A campaign code on a Waffo order (checkout-discount.ts): 25% off a $19.90 monthly plan. Waffo
// takes $4.97 off (it drops the fraction of a cent), so the first period nets $14.93 before tax;
// `subtotal` stays at the list price and `total` / `taxAmount` are the discounted ones.
const CODE = '5b1d4e7a-9c3f-4d6b-8e1a-4c700f8e2a9c'
const list = { credits: 2000, memberTier: null, cents: 1990 } as const
const discount = { code_id: CODE, code: 'SPRING', discount_percent: '25', discount_periods: '3', quoted_net_cents: '1493' }
const meta = { user_id: USER, product_id: 'starter_monthly', ...quoteMetadata(list), ...discount }
const paid = (period: number, charged: string, tax = '0.00', subtotal = '19.90') => ({
  orderId: 'ORD_sub', periodNumber: period, paymentStatus: 'succeeded', currency: 'USD', chargedAmount: charged,
  listPrice: { subtotal, taxAmount: tax, total: charged }, orderMetadata: meta,
})

const lastRenewal = (deps: ReturnType<typeof harness>) =>
  deps.db.rpc.mock.calls.filter(([fn]) => fn === 'settle_waffo_renewal_v2').at(-1)?.[1]

function harness(outcome: unknown = { applied: true, paid_until: null, free_credits: 0, credits: 2000 }) {
  const rpc = vi.fn().mockResolvedValue({ data: outcome, error: null })
  return { products: [testProduct('starter_monthly')], db: { rpc }, applyCodes: vi.fn(), trackBuy: vi.fn(), cancelOthers: vi.fn() }
}

it('accepts the discounted first payment and records the code with its pre-tax discount', async () => {
  const deps = harness()
  await expect(fulfilWaffoOrder(deps, { eventId: 'PAY_1', data: paid(1, '16.12', '1.19') }, 'subscription')).resolves.toBe('applied')
  expect(deps.db.rpc).toHaveBeenCalledWith('settle_waffo_order_v2', expect.objectContaining({ p_amount_total: 1612, p_amount_tax: 119 }))
  expect(deps.applyCodes).toHaveBeenCalledWith(expect.objectContaining({ codeId: CODE, amountDiscount: 497 }))
  // Analytics revenue is the discounted pre-tax charge, not Waffo's list-price subtotal.
  expect(deps.trackBuy).toHaveBeenCalledWith(USER, expect.objectContaining({ amount_usd: 14.93 }), 'en', 'PAY_1', expect.anything())
})

it('takes a one-cent difference from a tax line but refuses a full-price or wrong first charge', async () => {
  await expect(fulfilWaffoOrder(harness(), { eventId: 'PAY_c', data: paid(1, '16.13', '1.19') }, 'subscription')).resolves.toBe('applied')
  for (const charged of ['19.90', '14.90']) {
    const deps = harness()
    await expect(fulfilWaffoOrder(deps, { eventId: 'PAY_x', data: paid(1, charged) }, 'subscription')).rejects.toThrow('differs')
    expect(deps.db.rpc).not.toHaveBeenCalled()
  }
  // The subtotal stays the list price; a discounted subtotal is not what Waffo documents.
  await expect(fulfilWaffoOrder(harness(), { eventId: 'PAY_s', data: paid(1, '14.93', '0.00', '14.93') }, 'subscription')).rejects.toThrow('differs')
})

it('checks discounted renewals against the discounted amount and later ones against the list price', async () => {
  const deps = harness({ outcome: 'applied' })
  await fulfilWaffoOrder(deps, { eventId: 'PAY_3', data: paid(3, '14.93') }, 'subscription')
  expect(lastRenewal(deps)).toEqual(expect.objectContaining({ p_period: 3, p_quoted: 1493, p_charged: 1493, p_subtotal: null }))
  await fulfilWaffoOrder(deps, { eventId: 'PAY_4', data: paid(4, '19.90') }, 'subscription')
  expect(lastRenewal(deps)).toEqual(expect.objectContaining({ p_period: 4, p_quoted: 1990, p_charged: 1990, p_subtotal: 1990 }))
  // A discounted period charged in full is sent to review by the RPC (charged − tax ≠ quoted).
  await fulfilWaffoOrder(deps, { eventId: 'PAY_2', data: paid(2, '19.90') }, 'subscription')
  expect(lastRenewal(deps)).toEqual(expect.objectContaining({ p_period: 2, p_quoted: 1493, p_charged: 1990 }))
  expect(deps.applyCodes).not.toHaveBeenCalled()
})

it('keeps a forever discount on every renewal and refuses half-written discount metadata', async () => {
  const deps = harness({ outcome: 'applied' })
  const forever = { ...paid(40, '14.93'), orderMetadata: { ...meta, discount_periods: 'forever' } }
  await fulfilWaffoOrder(deps, { eventId: 'PAY_40', data: forever }, 'subscription')
  expect(lastRenewal(deps)).toEqual(expect.objectContaining({ p_quoted: 1493 }))
  const partial = { ...paid(1, '14.93'), orderMetadata: { ...meta, quoted_net_cents: undefined } }
  await expect(fulfilWaffoOrder(harness(), { eventId: 'PAY_p', data: partial }, 'subscription')).rejects.toThrow('discount')
})
