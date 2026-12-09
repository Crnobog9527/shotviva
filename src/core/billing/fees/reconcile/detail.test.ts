import { describe, expect, it } from 'vitest'

import { AppError } from '../../../errors'
import { codeOf, detailOf, type PaymentView, type ReconcileDeps } from './view'
import { lookWaffo } from './waffo'

// The F4 warn log used to say only `INTERNAL`, which hid why a Waffo look failed in production.

describe('detailOf', () => {
  it('our own fixed message for an AppError, the name for anything else', () => {
    expect(detailOf(new AppError('INTERNAL', 'Waffo fee not in USD (hkd)'))).toBe('Waffo fee not in USD (hkd)')
    expect(codeOf(new AppError('INTERNAL', 'Waffo fee not in USD (hkd)'))).toBe('INTERNAL')
    expect(detailOf(new TypeError('secret buyer@example.com'))).toBe('TypeError')
    expect(detailOf('x')).toBe('error')
  })
})

describe('lookWaffo', () => {
  it('a settlement in another currency fails with the currency named', async () => {
    const view = { payment_id: 5, created_at: '2026-11-24T10:00:00Z', waffo_payment_id: 'PAY_1', amount_total: 4990, refunds: [], scopes: [] } as unknown as PaymentView
    const deps = {
      now: () => new Date('2026-12-09T00:00:00Z'),
      waffo: { payment: async () => ({ feeCents: 150, currency: 'hkd', settledAt: null }), refund: async () => null },
    } as unknown as ReconcileDeps
    const counters = { written: 0, conflicts: 0 }
    await expect(lookWaffo(deps, counters, view)).rejects.toThrow('Waffo fee not in USD (hkd)')
  })
})
