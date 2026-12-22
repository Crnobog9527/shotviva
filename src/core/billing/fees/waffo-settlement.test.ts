import { generateKeyPairSync } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const config = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('../waffo/config', () => ({ waffoConfig: () => config.current }))
config.current = { merchantId: 'MER_test', storeId: 'STO_test', privateKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey }

import { waffoSettlementApi } from './waffo-settlement'

// The fields as Waffo's GraphQL answers them (test mode, 2026-12-22); the amounts are made up.
const usdCard = {
  feeAmount: '1.10', feeCurrency: 'USD', feeAmountSettlement: '1.10', settlementCurrency: 'USD',
  orderAmount: '20.00', orderCurrency: 'USD', orderAmountSettlement: '20.00', settledAt: '2026-12-20T00:00:00Z',
}

async function read(info: Record<string, unknown> | null) {
  const request = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: { item: { id: 'PAY_1', settlementInfo: info } } }), { status: 200 }))
  return waffoSettlementApi(request).payment('PAY_1')
}

describe('waffoSettlementApi', () => {
  it('a USD card payment, and nothing before it settles', async () => {
    expect(await read(usdCard)).toEqual({ feeCents: 110, currency: 'usd', settledAt: '2026-12-20T00:00:00Z' })
    expect(await read(null)).toBeNull()
  })

  it('WeChat Pay: a fee charged in HKD is read as settled, in USD', async () => {
    expect(await read({ ...usdCard, feeAmount: '8.60', feeCurrency: 'HKD' })).toMatchObject({ feeCents: 110, currency: 'usd' })
  })

  it('settled in HKD: converted at the rate Waffo settled that USD order', async () => {
    const info = { ...usdCard, feeAmount: '8.60', feeCurrency: 'HKD', feeAmountSettlement: '8.60', settlementCurrency: 'HKD', orderAmountSettlement: '156.00' }
    expect(await read(info)).toMatchObject({ feeCents: 110, currency: 'usd' })
  })

  it('a refund with no fee comes with an empty currency: zero, not an error', async () => {
    expect(await read({ ...usdCard, feeAmount: '0', feeCurrency: '', feeAmountSettlement: '0.00' })).toMatchObject({ feeCents: 0, currency: 'usd' })
  })

  it('never guesses a rate: without USD anywhere the currencies are passed on, and the caller refuses them', async () => {
    const info = { ...usdCard, feeAmount: '8.60', feeCurrency: 'HKD', feeAmountSettlement: null, settlementCurrency: 'HKD', orderCurrency: 'CNY' }
    expect(await read(info)).toMatchObject({ currency: 'hkd/hkd/cny' })
  })
})
