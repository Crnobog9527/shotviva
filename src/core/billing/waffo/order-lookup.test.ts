import { generateKeyPairSync } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const config = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('./config', () => ({
  waffoConfig: () => {
    if (!config.current) throw new Error('not configured')
    return config.current
  },
}))

import { lookupWaffoOrders, waffoExternalId } from './order-lookup'

const TOKEN_A = '11111111-1111-4111-8111-111111111111'
const TOKEN_B = '22222222-2222-4222-8222-222222222222'

const order = (over: Record<string, unknown>) => ({
  id: 'ORD_a',
  status: 'canceled',
  createdAt: '2026-12-07T13:54:00.000Z',
  updatedAt: '2026-12-07T17:56:00.000Z',
  orderMerchantExternalId: waffoExternalId(TOKEN_A),
  payments: [],
  ...over,
})

const answer = (onetimeOrders: unknown[], subscriptionOrders: unknown[] = []) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: { onetimeOrders, subscriptionOrders } }), { status: 200 }))

beforeEach(() => {
  config.current = { merchantId: 'MER_test', storeId: 'STO_test', privateKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey }
})
afterEach(() => vi.restoreAllMocks())

describe('Waffo order lookup for the admin', () => {
  it('asks once for every attempt by external order id, without buyer fields', async () => {
    const request = answer([])
    expect(await lookupWaffoOrders([TOKEN_A, TOKEN_B], request)).toEqual(new Map())
    expect(request).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String(request.mock.calls[0]![1]!.body))
    expect(body.variables).toEqual({ s: 'STO_test', ids: [`v2_${TOKEN_A}`, `v2_${TOKEN_B}`] })
    expect(body.query).not.toMatch(/buyer|email/i)
  })

  it("takes Waffo's close time from the canceled payment, which its transaction list shows", async () => {
    const closed = order({ payments: [{ id: 'PAY_1', status: 'canceled', failureReason: 'Timeout close', createdAt: '2026-12-07T17:56:00.000Z' }] })
    const found = await lookupWaffoOrders([TOKEN_A], answer([closed]))
    expect(found!.get(TOKEN_A)).toEqual([
      { orderId: 'ORD_a', createdAt: '2026-12-07T13:54:00.000Z', closedAt: '2026-12-07T17:56:00.000Z', timedOut: true, payments: [{ id: 'PAY_1', status: 'canceled' }] },
    ])
  })

  it('reads a close from the order itself, and none for a pending or a paid-then-canceled order', async () => {
    const found = await lookupWaffoOrders(
      [TOKEN_A, TOKEN_B],
      answer(
        [order({}), order({ id: 'ORD_p', status: 'pending', createdAt: '2026-12-07T14:00:00.000Z', payments: [{ id: 'PAY_2', status: 'failed' }] })],
        [order({ id: 'ORD_s', orderMerchantExternalId: waffoExternalId(TOKEN_B), payments: [{ id: 'PAY_3', status: 'succeeded' }] })],
      ),
    )
    expect(found!.get(TOKEN_A)!.map((o) => [o.orderId, o.closedAt, o.timedOut])).toEqual([
      ['ORD_a', '2026-12-07T17:56:00.000Z', false],
      ['ORD_p', null, false],
    ])
    expect(found!.get(TOKEN_B)![0]).toMatchObject({ orderId: 'ORD_s', closedAt: null })
  })

  it('answers null instead of failing the page, and asks nothing for no Waffo rows', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await lookupWaffoOrders([TOKEN_A], vi.fn<typeof fetch>(async () => new Response('{}', { status: 500 })))).toBeNull()
    expect(await lookupWaffoOrders([TOKEN_A], vi.fn<typeof fetch>(async () => Promise.reject(new Error('timeout'))))).toBeNull()
    config.current = null
    expect(await lookupWaffoOrders([TOKEN_A], answer([]))).toBeNull()
    const request = answer([])
    expect(await lookupWaffoOrders([], request)).toEqual(new Map())
    expect(request).not.toHaveBeenCalled()
  })
})
