import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TEST_PRODUCTS } from '../stripe/test-products'
import { buyerPrefillEmail } from './contact-email'
import { handleWaffoWebhook, type WaffoWebhookDeps } from './webhook'
import { WAFFO_STORE, orderCompleted, signWaffo, subscriptionPaid, waffoKeys } from '../../../../tests/fakes/waffo'

vi.mock('server-only', () => ({}))

// 联系邮箱: what a paid webhook saves and what pre-fills the next checkout. The newest-wins and
// grant rules run against real Postgres in tests/db/waffo-contact-email.test.ts.

const USER = '00000000-0000-4000-8000-000000000001'
const EMAIL = 'buyer@example.com'
const keys = waffoKeys()
const NOW = 1_800_000_000_000

let rpc: ReturnType<typeof vi.fn>
let deps: WaffoWebhookDeps
let logged: string[]

const settled = (applied: boolean) => async (fn: string) =>
  fn === 'payment_fee_target' ? { data: null, error: null }
    : fn === 'record_buyer_contact_email' ? { data: true, error: null }
      : { data: { applied, credits: 20, free_credits: 0, paid_until: null }, error: null }

beforeEach(() => {
  rpc = vi.fn(settled(true))
  deps = { db: { rpc } as unknown as WaffoWebhookDeps['db'], products: TEST_PRODUCTS, applyCodes: vi.fn(), publicKey: keys.publicKey, storeId: WAFFO_STORE, mode: 'test', now: () => NOW, trackBuy: vi.fn() }
  logged = []
  for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((line) => { logged.push(String(line)) })
})
afterEach(() => vi.restoreAllMocks())

const deliver = (event: unknown) => {
  const raw = JSON.stringify(event)
  return handleWaffoWebhook(deps, { body: raw, signature: signWaffo(raw, keys.privateKey, NOW) })
}
const saves = () => rpc.mock.calls.filter(([fn]) => fn === 'record_buyer_contact_email').map(([, args]) => args)

describe('a paid Waffo webhook', () => {
  it('saves the buyer email with the order and the payment time, after the grant', async () => {
    const event = orderCompleted({ userId: USER, productId: 'pack_s', buyerEmail: ` ${EMAIL} ` })
    expect((await deliver(event)).body).toMatchObject({ outcome: 'applied' })
    expect(saves()).toEqual([{ p_user_id: USER, p_email: EMAIL, p_order_id: event.data.orderId, p_captured_at: event.timestamp, p_renewal: false }])
    const order = rpc.mock.calls.map(([fn]) => fn)
    expect(order.indexOf('settle_waffo_order')).toBeLessThan(order.indexOf('record_buyer_contact_email'))
  })

  it('marks a subscription renewal, which only fills an empty row', async () => {
    await deliver(subscriptionPaid({ userId: USER, productId: 'pro_monthly', periodNumber: 1, buyerEmail: EMAIL }))
    await deliver(subscriptionPaid({ userId: USER, productId: 'pro_monthly', periodNumber: 3, buyerEmail: EMAIL }))
    expect(saves().map((args) => (args as { p_renewal: boolean }).p_renewal)).toEqual([false, true])
  })

  it('a repeated event saves the same values again (the database keeps one)', async () => {
    rpc.mockImplementation(settled(false))
    const event = orderCompleted({ userId: USER, productId: 'pack_s', buyerEmail: EMAIL })
    expect((await deliver(event)).body).toMatchObject({ outcome: 'replayed' })
    await deliver(event)
    expect(saves()).toHaveLength(2)
    expect(saves()[1]).toEqual(saves()[0])
  })

  it.each([['missing', undefined], ['empty', ''], ['not an address', 'not-an-email'], ['not a string', { a: 1 }], ['too long', `${'a'.repeat(250)}@x.co`]])(
    '%s email: grants as usual and saves nothing', async (_, buyerEmail) => {
      expect(await deliver(orderCompleted({ userId: USER, productId: 'pack_s', buyerEmail }))).toMatchObject({ status: 200, body: { outcome: 'applied' } })
      expect(saves()).toEqual([])
    })

  it('an unpaid order saves nothing', async () => {
    await deliver(orderCompleted({ userId: USER, productId: 'pack_s', paymentStatus: 'failed', buyerEmail: EMAIL }))
    expect(saves()).toEqual([])
  })

  it.each([
    ['answers an error', () => Promise.resolve({ data: null, error: { code: '23514', message: `Failing row contains (${EMAIL})` } })],
    ['throws', () => Promise.reject(new Error(`connection reset near ${EMAIL}`))],
  ])('a save that %s never fails the grant, and the address is never logged', async (_, failure) => {
    rpc.mockImplementation((fn: string) => fn === 'record_buyer_contact_email' ? failure() : settled(true)(fn))
    expect(await deliver(orderCompleted({ userId: USER, productId: 'pack_s', buyerEmail: EMAIL }))).toMatchObject({ status: 200, body: { outcome: 'applied' } })
    expect(logged.join('\n')).toContain('waffo buyer email not saved')
    expect(logged.join('\n')).not.toContain(EMAIL)
  })
})

describe('buyerPrefillEmail', () => {
  const db = (answer: () => Promise<unknown>) => {
    const read = vi.fn(answer)
    return { read, client: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: read }) }) }) } as never }
  }
  const saved = (email: string | null) => db(async () => ({ data: email ? { email } : null, error: null }))

  it('the account email wins, and the saved one is not read', async () => {
    const { client, read } = saved('other@example.com')
    expect(await buyerPrefillEmail(client, { id: USER, email: EMAIL })).toBe(EMAIL)
    expect(read).not.toHaveBeenCalled()
  })

  it.each([[null], ['']])('a phone account (email %j) gets the saved contact email', async (email) => {
    expect(await buyerPrefillEmail(saved(EMAIL).client, { id: USER, email })).toBe(EMAIL)
  })

  it('nothing known: no email', async () => {
    expect(await buyerPrefillEmail(saved(null).client, { id: USER, email: null })).toBeUndefined()
  })

  it('a failed read leaves the field empty', async () => {
    for (const answer of [async () => ({ data: null, error: { message: 'x' } }), async () => { throw new Error('down') }]) {
      expect(await buyerPrefillEmail(db(answer).client, { id: USER, email: null })).toBeUndefined()
    }
  })
})
