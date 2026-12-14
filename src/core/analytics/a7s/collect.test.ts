import { describe, expect, it, vi } from 'vitest'

import { A7S_COLLECT_URL, a7sPayment, sendToA7s } from './collect'

const at = new Date('2026-12-14T00:00:00Z')

describe('a7sPayment', () => {
  it('reports the payment by its own id, in currency units', () => {
    expect(a7sPayment({ kind: 'payment', orderId: 'cs_1', amountUsd: 19.99, at })).toEqual({ kind: 'payment', order_id: 'cs_1', amount: 19.99, currency: 'USD', t: at.getTime() / 1000 })
    expect(a7sPayment({ kind: 'renewal', orderId: 'in_1', amountUsd: 5, at })?.kind).toBe('renewal')
  })

  it('sends nothing without an id or a positive amount', () => {
    expect(a7sPayment({ kind: 'payment', orderId: undefined, amountUsd: 5, at })).toBeNull()
    expect(a7sPayment({ kind: 'payment', orderId: 'x', amountUsd: 0, at })).toBeNull()
    expect(a7sPayment({ kind: 'payment', orderId: 'x', amountUsd: '5', at })).toBeNull()
    expect(a7sPayment({ kind: 'payment', orderId: 'x'.repeat(257), amountUsd: 5, at })).toBeNull()
  })
})

describe('sendToA7s', () => {
  it('posts with the key and warns with the status only on a refusal', async () => {
    const warn = vi.fn()
    const fetch = vi.fn(async () => ({ ok: false, status: 401 }))
    await sendToA7s('a7s_sk_x', [{ kind: 'payment' }], warn, fetch)
    expect(fetch).toHaveBeenCalledWith(A7S_COLLECT_URL, expect.objectContaining({ body: JSON.stringify({ events: [{ kind: 'payment' }] }) }))
    expect(warn).toHaveBeenCalledWith('a7s collect rejected', { status: 401 })
    expect(JSON.stringify(warn.mock.calls)).not.toContain('a7s_sk_x')
  })

  it('never throws', async () => {
    const warn = vi.fn()
    await expect(sendToA7s('k', [], warn, () => Promise.reject(new TypeError('net')))).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith('a7s collect not sent', { error: 'TypeError' })
  })
})
