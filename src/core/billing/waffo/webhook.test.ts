import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TEST_PRODUCTS } from '../stripe/test-products'
import { chargedMethod, paymentFacts, readWaffoOrder, toCents } from './payment-facts'
import { WAFFO_SIGNATURE_WINDOW_MS, handleWaffoWebhook, verifyWaffoEvent, type WaffoWebhookDeps } from './webhook'
import { WAFFO_STORE, orderCompleted, refundSucceeded, signWaffo, subscriptionPaid, subscriptionState, waffoKeys } from '../../../../tests/fakes/waffo'

// Signature and routing rules, and the arguments handed to settle_waffo_order; the grant itself runs against real Supabase in
// tests/db/waffo-webhook.test.ts.

const USER = '00000000-0000-4000-8000-000000000001'
const keys = waffoKeys()
const otherKeys = waffoKeys()
const NOW = 1_800_000_000_000

let rpc: ReturnType<typeof vi.fn>
let deps: WaffoWebhookDeps

beforeEach(() => {
  // payment_fee_target (F3's fee step) finds no payments row in these tests, so no fee is written.
  rpc = vi.fn(async (fn: string) => fn === 'payment_fee_target' ? { data: null, error: null } : { data: { applied: true, credits: 20, free_credits: 0, paid_until: null }, error: null })
  deps = {
    db: { rpc } as unknown as WaffoWebhookDeps['db'],
    products: TEST_PRODUCTS,
    applyCodes: vi.fn(),
    publicKey: keys.publicKey,
    storeId: WAFFO_STORE,
    mode: 'test',
    now: () => NOW,
    trackBuy: vi.fn(),
  }
})

const body = (event: unknown) => JSON.stringify(event)

describe('verifyWaffoEvent', () => {
  const event = orderCompleted({ userId: USER, productId: 'pack_s' })
  const raw = body(event)

  it('accepts Waffo’s signature over t.rawBody', () => {
    expect(verifyWaffoEvent(deps, raw, signWaffo(raw, keys.privateKey, NOW))?.eventId).toBe(event.eventId)
  })

  it('accepts a retry that replays the original t up to 45 minutes later', () => {
    const t = NOW - WAFFO_SIGNATURE_WINDOW_MS + 1000
    expect(verifyWaffoEvent(deps, raw, signWaffo(raw, keys.privateKey, t))).not.toBeNull()
  })

  it.each([
    ['another key', () => signWaffo(raw, otherKeys.privateKey, NOW)],
    ['a missing header', () => null],
    ['a malformed header', () => 'v1=abc,t=1'],
    ['a stale timestamp', () => signWaffo(raw, keys.privateKey, NOW - WAFFO_SIGNATURE_WINDOW_MS - 1000)],
    ['a future timestamp', () => signWaffo(raw, keys.privateKey, NOW + 120_000)],
  ])('rejects %s', (_, header) => {
    expect(verifyWaffoEvent(deps, raw, header())).toBeNull()
  })

  it('rejects a body changed after signing', () => {
    const header = signWaffo(raw, keys.privateKey, NOW)
    expect(verifyWaffoEvent(deps, raw.replace('pack_s', 'pack_l'), header)).toBeNull()
  })

  it('rejects a validly signed event for another store or the other environment', () => {
    for (const other of [orderCompleted({ userId: USER, productId: 'pack_s', storeId: 'STO_other' }), orderCompleted({ userId: USER, productId: 'pack_s', mode: 'prod' })]) {
      const text = body(other)
      expect(verifyWaffoEvent(deps, text, signWaffo(text, keys.privateKey, NOW))).toBeNull()
    }
  })
})

describe('handleWaffoWebhook', () => {
  const deliver = (event: unknown) => {
    const raw = body(event)
    return handleWaffoWebhook(deps, { body: raw, signature: signWaffo(raw, keys.privateKey, NOW) })
  }

  it('answers 400 on a bad signature and never calls the database', async () => {
    const raw = body(orderCompleted({ userId: USER, productId: 'pack_s' }))
    const result = await handleWaffoWebhook(deps, { body: raw, signature: signWaffo(raw, otherKeys.privateKey, NOW) })
    expect(result).toEqual({ status: 400, body: { code: 'INVALID_SIGNATURE' } })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('grants an order through apply_purchase keyed by the event id', async () => {
    const event = orderCompleted({ userId: USER, productId: 'pack_s', method: 'alipay' })
    expect(await deliver(event)).toEqual({ status: 200, body: { received: true, outcome: 'applied' } })
    expect(rpc).toHaveBeenCalledWith('settle_waffo_order', {
      p_user_id: USER,
      p_product_id: 'pack_s',
      p_payment_id: event.eventId,
      p_order_id: event.data.orderId,
      p_amount_total: 2149,
      p_currency: 'usd',
      p_amount_tax: 159,
      p_method: 'alipay',
    })
    expect(deps.trackBuy).toHaveBeenCalledWith(USER, expect.objectContaining({ channel: 'waffo', form: 'one_time', method: 'alipay', amount_usd: 19.9 }), 'en', expect.any(String), { renewal: false })
  })

  it('ignores events this site never starts', async () => {
    // Plan changes are never started from this site: acknowledged, nothing applied.
    expect((await deliver({ ...refundSucceeded('PAY_1'), eventType: 'subscription.plan_change_scheduled' })).status).toBe(200)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('answers 500 (Waffo retries) when the order carries no metadata from our checkout', async () => {
    const result = await deliver(orderCompleted({ userId: USER, productId: 'pack_s', metadata: {} }))
    expect(result.status).toBe(500)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('answers 500 when the database fails, so the retry can grant', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } })
    expect((await deliver(orderCompleted({ userId: USER, productId: 'pack_s' }))).status).toBe(500)
  })
})

describe('handleWaffoWebhook, refunds (T71)', () => {
  const deliver = (event: unknown) => {
    const raw = body(event)
    return handleWaffoWebhook(deps, { body: raw, signature: signWaffo(raw, keys.privateKey, NOW) })
  }

  it('a refund goes to record_waffo_refund, keyed by its event id, with its own amount in cents (T71)', async () => {
    const event = refundSucceeded('PAY_1')
    const withAmount = { ...event, data: { ...event.data, refundedAmount: '10.00', amount: '9.00' } }
    rpc.mockResolvedValueOnce({ data: null, error: null })
    expect(await deliver(withAmount)).toMatchObject({ status: 200, body: { outcome: 'unknown_payment' } })
    expect(rpc).toHaveBeenCalledWith('record_waffo_refund', { p_payment_id: 'PAY_1', p_refund_ref: event.eventId, p_amount: 1000 })
  })

  it('a refund with no amount counts as the rest (null), and a refund.failed-shaped body is skipped', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null })
    const event = refundSucceeded('PAY_1')
    await deliver(event)
    expect(rpc).toHaveBeenCalledWith('record_waffo_refund', expect.objectContaining({ p_amount: null }))
    rpc.mockClear()
    expect(await deliver({ ...event, data: { ...event.data, refundStatus: 'failed' } })).toMatchObject({ status: 200, body: { outcome: 'not_succeeded' } })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('a refunded membership cancels its own card subscription (T71)', async () => {
    const cancelRefunded = vi.fn(async () => 'cancelled' as const)
    rpc.mockResolvedValueOnce({
      data: {
        payment_id: 7, user_id: USER, product_id: 'pro_monthly', status: 'refunded', amount_total: 4990, amount_refunded: 4990,
        currency: 'usd', credits_clawed_back: 135, clawback_shortfall: 0, membership_ended: true, waffo_order_id: 'ORD_sub1',
      },
      error: null,
    })
    const raw = body(refundSucceeded('PAY_1'))
    const result = await handleWaffoWebhook({ ...deps, cancelRefunded }, { body: raw, signature: signWaffo(raw, keys.privateKey, NOW) })
    expect(result).toMatchObject({ status: 200, body: { outcome: 'recorded' } })
    expect(cancelRefunded).toHaveBeenCalledWith(USER, { waffoOrderId: 'ORD_sub1' })
  })

  it('a refund the database cannot record answers 500, so Waffo redelivers it', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } })
    expect((await deliver(refundSucceeded('PAY_1'))).status).toBe(500)
  })
})

describe('handleWaffoWebhook, card subscriptions (T50)', () => {
  const deliver = (event: unknown) => {
    const raw = body(event)
    return handleWaffoWebhook(deps, { body: raw, signature: signWaffo(raw, keys.privateKey, NOW) })
  }

  it('grants every subscription charge through settle_waffo_order, keyed by the payment id (T50)', async () => {
    const event = subscriptionPaid({ userId: USER, productId: 'pro_monthly', orderId: 'ORD_sub1', periodNumber: 2 })
    const result = await deliver(event)
    expect(result).toMatchObject({ status: 200, body: { outcome: 'applied' } })
    expect(rpc).toHaveBeenCalledWith('settle_waffo_order', expect.objectContaining({ p_user_id: USER, p_product_id: 'pro_monthly', p_payment_id: event.eventId, p_order_id: 'ORD_sub1', p_method: 'card' }))
    expect(deps.trackBuy).toHaveBeenCalledWith(USER, expect.objectContaining({ form: 'subscription', channel: 'waffo', product_id: 'pro_monthly' }), 'en', expect.any(String), { renewal: true })
  })

  it('a failed charge (past_due) grants nothing and only updates the mirror', async () => {
    rpc.mockResolvedValue({ data: true, error: null })
    const event = subscriptionState({ userId: USER, productId: 'pro_monthly', orderId: 'ORD_sub1', eventType: 'subscription.past_due', orderStatus: 'past_due', timestamp: '2026-12-06T08:31:00.000Z' })
    expect((await deliver(event)).status).toBe(200)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('sync_waffo_subscription', {
      p_user_id: USER,
      p_order_id: 'ORD_sub1',
      p_product_id: 'pro_monthly',
      p_status: 'past_due',
      p_current_period_end: null,
      p_cancel_at_period_end: false,
      p_event_at: '2026-12-06T08:31:00.000Z',
    })
  })

  it.each([
    ['subscription.activated', 'active', 'active', false],
    ['subscription.renewed', 'active', 'active', false],
    ['subscription.recovered', 'active', 'active', false],
    ['subscription.canceling', 'canceling', 'active', true],
    ['subscription.uncanceled', 'active', 'active', false],
    ['subscription.canceled', 'canceled', 'canceled', false],
  ])('%s (%s) mirrors as %s, cancel_at_period_end %s', async (eventType, orderStatus, status, cancel) => {
    rpc.mockResolvedValue({ data: true, error: null })
    const event = subscriptionState({ userId: USER, productId: 'max_yearly', orderId: 'ORD_sub2', eventType, orderStatus, currentPeriodEnd: '2027-11-06' })
    expect((await deliver(event)).status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('sync_waffo_subscription', expect.objectContaining({ p_status: status, p_cancel_at_period_end: cancel, p_current_period_end: '2027-11-06T00:00:00.000Z' }))
  })
})

// The upgrade step (T66): a paid membership hands the buyer to cancelOthers, keeping the order
// just paid; packs never do; a replay asks again (the step is idempotent).
describe('handleWaffoWebhook, upgrades (T66)', () => {
  const deliver = (event: unknown) => {
    const raw = body(event)
    return handleWaffoWebhook(deps, { body: raw, signature: signWaffo(raw, keys.privateKey, NOW) })
  }

  it('a card subscription charge keeps its own order and cancels the others', async () => {
    const cancelOthers = vi.fn(async () => ({ cancelled: 1, failed: 0 }))
    deps = { ...deps, cancelOthers }
    await deliver(subscriptionPaid({ userId: USER, productId: 'max_monthly', orderId: 'ORD_new' }))
    expect(cancelOthers).toHaveBeenCalledWith(USER, { waffoOrderId: 'ORD_new' })
  })

  it('a one-time membership keeps nothing; a pack calls nothing', async () => {
    const cancelOthers = vi.fn(async () => ({ cancelled: 0, failed: 0 }))
    deps = { ...deps, cancelOthers }
    await deliver(orderCompleted({ userId: USER, productId: 'pro_monthly' }))
    expect(cancelOthers).toHaveBeenCalledWith(USER, { waffoOrderId: null })
    cancelOthers.mockClear()
    await deliver(orderCompleted({ userId: USER, productId: 'pack_s' }))
    expect(cancelOthers).not.toHaveBeenCalled()
  })

  it('a replayed charge still runs the step, and it runs after the grant', async () => {
    const order: string[] = []
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'payment_fee_target') return { data: null, error: null }
      order.push('settle')
      return { data: { applied: false, credits: 20, free_credits: 0, paid_until: null }, error: null }
    })
    const cancelOthers = vi.fn(async () => {
      order.push('cancel')
      return { cancelled: 0, failed: 0 }
    })
    deps = { ...deps, cancelOthers }
    const result = await deliver(subscriptionPaid({ userId: USER, productId: 'pro_yearly', orderId: 'ORD_new' }))
    expect(result).toMatchObject({ status: 200, body: { outcome: 'replayed' } })
    expect(order).toEqual(['settle', 'cancel'])
  })
})

// Codex's Waffo run (2026-11-07): Waffo leaves the old order `canceling` until its period end.
// A charge or a resume on an order an upgrade ended is handed to refuseEnded; refused, it grants
// nothing (T66).
describe('handleWaffoWebhook, orders an upgrade ended (T66)', () => {
  const deliver = (event: unknown) => {
    const raw = body(event)
    return handleWaffoWebhook(deps, { body: raw, signature: signWaffo(raw, keys.privateKey, NOW) })
  }

  it('a renewal charge on an ended order grants nothing', async () => {
    const refuseEnded = vi.fn(async () => true)
    deps = { ...deps, refuseEnded }
    const event = subscriptionPaid({ userId: USER, productId: 'starter_monthly', orderId: 'ORD_old', periodNumber: 2 })
    expect(await deliver(event)).toMatchObject({ status: 200, body: { outcome: 'ended' } })
    expect(refuseEnded).toHaveBeenCalledWith({ orderId: 'ORD_old', at: expect.any(String), what: 'charge' })
    expect(rpc).not.toHaveBeenCalledWith('settle_waffo_order', expect.anything())
    expect(deps.trackBuy).not.toHaveBeenCalled()
  })

  it('a charge on a live order still grants; one-time orders are never checked', async () => {
    const refuseEnded = vi.fn(async () => false)
    deps = { ...deps, refuseEnded }
    expect(await deliver(subscriptionPaid({ userId: USER, productId: 'pro_monthly', orderId: 'ORD_new' }))).toMatchObject({ body: { outcome: 'applied' } })
    expect(rpc).toHaveBeenCalledWith('settle_waffo_order', expect.objectContaining({ p_order_id: 'ORD_new' }))
    refuseEnded.mockClear()
    await deliver(orderCompleted({ userId: USER, productId: 'pack_s' }))
    expect(refuseEnded).not.toHaveBeenCalled()
  })

  it('a resume (uncanceled) of an ended order, which the mirror leaves unchanged, is cancelled again', async () => {
    rpc.mockResolvedValue({ data: false, error: null })
    const refuseEnded = vi.fn(async () => true)
    deps = { ...deps, refuseEnded }
    const event = subscriptionState({ userId: USER, productId: 'starter_monthly', orderId: 'ORD_old', eventType: 'subscription.uncanceled', orderStatus: 'active', timestamp: '2026-11-20T10:00:00.000Z' })
    expect(await deliver(event)).toMatchObject({ status: 200, body: { outcome: 'ended' } })
    expect(refuseEnded).toHaveBeenCalledWith({ orderId: 'ORD_old', at: '2026-11-20T10:00:00.000Z', what: 'reactivation' })
  })

  it('a canceling event the mirror ignores is no resume', async () => {
    rpc.mockResolvedValue({ data: false, error: null })
    const refuseEnded = vi.fn(async () => true)
    deps = { ...deps, refuseEnded }
    const event = subscriptionState({ userId: USER, productId: 'starter_monthly', orderId: 'ORD_old', eventType: 'subscription.canceling', orderStatus: 'canceling' })
    expect(await deliver(event)).toMatchObject({ body: { outcome: 'unchanged' } })
    expect(refuseEnded).not.toHaveBeenCalled()
  })
})

describe('paymentFacts', () => {
  const pack = TEST_PRODUCTS.find((p) => p.id === 'pack_s')!
  const order = (data: Record<string, unknown>) => readWaffoOrder('PAY_1', { orderId: 'ORD_1', orderMetadata: { user_id: USER, product_id: 'pack_s' }, ...data })

  it('records what Waffo charged, tax included, in cents', () => {
    expect(paymentFacts(order({ chargedAmount: '10.79', currency: 'USD', listPrice: { total: '10.79', subtotal: '9.90', taxAmount: '0.89' } }), pack))
      .toEqual({ orderId: 'ORD_1', amountTotal: 1079, amountTax: 89, currency: 'usd', method: 'card', subtotalUsd: 9.9 })
  })

  it('falls back to the list total, then to the site price, never refusing a paid order', () => {
    expect(paymentFacts(order({ listPrice: { total: '9.9' } }), pack)).toMatchObject({ amountTotal: 990, amountTax: 0, subtotalUsd: 9.9 })
    expect(paymentFacts(order({}), pack)).toMatchObject({ amountTotal: 990, amountTax: 0, currency: 'usd' })
  })

  it('reads the recorded method from the payload: WeChat Pay, Alipay, and card for cards and card wallets', () => {
    const method = (paymentMethod?: string, paymentMethodBrand?: string) => chargedMethod({ paymentMethod, paymentMethodBrand })
    // Real shape (docs.waffo.ai "Webhooks"): both wallets arrive as paymentMethod "ewallet".
    expect(method('ewallet', 'wechatpay')).toBe('wechat_pay')
    expect(method('EWALLET', 'WeChatPay')).toBe('wechat_pay')
    expect(method('wechat', undefined)).toBe('wechat_pay')
    expect(method('ewallet', 'alipay')).toBe('alipay')
    expect(method('ewallet', 'alipayhk')).toBe('alipay')
    expect(method('ALIPAY', undefined)).toBe('alipay')
    for (const brand of ['visa', 'mastercard', 'amex', 'applepay', 'googlepay']) expect(method('card', brand)).toBe('card')
    expect(method('applepay', undefined)).toBe('card')
    expect(method('googlepay', undefined)).toBe('card')
    expect(method(undefined, undefined)).toBe('card')
    expect(toCents('1234.5')).toBe(123450)
  })

  it('records the method without touching the amounts', () => {
    const base = { chargedAmount: '10.79', currency: 'USD', listPrice: { total: '10.79', subtotal: '9.90', taxAmount: '0.89' } }
    const wechat = paymentFacts(order({ ...base, paymentMethod: 'ewallet', paymentMethodBrand: 'wechatpay' }), pack)
    const card = paymentFacts(order({ ...base, paymentMethod: 'card', paymentMethodBrand: 'visa' }), pack)
    expect(wechat).toEqual({ ...card, method: 'wechat_pay' })
  })
})
