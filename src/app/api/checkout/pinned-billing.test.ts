import { NextRequest } from 'next/server'
import { beforeEach, expect, it, vi } from 'vitest'

import { findRetry } from './pinned'

// A retried Waffo checkout whose session was never created still carries the pre-fill (the org
// owner's 开票信息, #844, and the buyer's email): neither is in the saved params, so it is read again.
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), finish: vi.fn(), prefill: vi.fn(), resume: vi.fn(), stripe: vi.fn() }))
vi.mock('@/core/auth', () => ({ createAdminSupabase: () => ({ rpc: mocks.rpc }) }))
vi.mock('@/core/billing/catalog-attempt', async (original) => ({
  ...(await original<typeof import('@/core/billing/catalog-attempt')>()),
  resumeAttempt: mocks.resume,
  finishWaffo: mocks.finish,
  finishStripe: mocks.stripe,
}))
vi.mock('@/core/billing/stripe', async (original) => ({ ...(await original<typeof import('@/core/billing/stripe')>()), stripeClient: () => ({}) }))
vi.mock('@/core/billing/waffo', () => ({ waffoClient: () => ({}), buyerPrefill: mocks.prefill }))

const PREFILL = { billingDetail: { country: 'CN', isBusiness: true, businessName: 'Acme', taxId: '91310000MA1FL0000X' }, buyerEmail: 'buyer@example.com' }
const BUYER = { id: 'buyer', email: null }

const retry = (channel: 'waffo' | 'stripe') => findRetry(
  new NextRequest('https://pr.test/api/checkout', { method: 'POST', headers: { 'idempotency-key': 'd1141cd3-3024-43d0-ad54-2969fd05edce' } }),
  BUYER, { product_id: 'pack_s', pricing_version: 'v2', method: 'card', locale: 'en' }, channel)

beforeEach(() => {
  mocks.prefill.mockReset().mockResolvedValue(PREFILL)
  mocks.finish.mockReset().mockResolvedValue({ url: 'https://checkout.waffo.ai/s/cs_1' })
  mocks.stripe.mockReset().mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/cs_1' })
  mocks.resume.mockReset().mockResolvedValue({ params: {}, session_id: null, session_url: null })
})

it('passes the pre-fill to finishWaffo on a retry', async () => {
  await retry('waffo')
  expect(mocks.prefill).toHaveBeenCalledWith(expect.anything(), BUYER)
  expect(mocks.finish.mock.calls[0]![5]).toEqual(PREFILL)
})

it('a session that already exists, or Stripe: no pre-fill read', async () => {
  mocks.resume.mockResolvedValue({ params: {}, session_id: 'cs_1', session_url: 'https://checkout.waffo.ai/s/cs_1' })
  await retry('waffo')
  mocks.resume.mockResolvedValue({ params: {}, session_id: null, session_url: null })
  await retry('stripe')
  expect(mocks.prefill).not.toHaveBeenCalled()
})
