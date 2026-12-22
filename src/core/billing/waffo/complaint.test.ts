import { beforeEach, describe, expect, it, vi } from 'vitest'

const notifyOwner = vi.hoisted(() => vi.fn())
vi.mock('../../alerts', () => ({ notifyOwner }))

import { signWaffo, waffoKeys, WAFFO_STORE } from '../../../../tests/fakes/waffo'
import { TEST_PRODUCTS } from '../stripe/test-products'
import { handleWaffoWebhook, type WaffoWebhookDeps } from './webhook'

// dispute.* as documented (docs.waffo.ai Webhooks, read 2026-12-22): told to the Owner, nothing else.

const keys = waffoKeys()
const rpc = vi.fn()
const deps = { db: { rpc } as unknown as WaffoWebhookDeps['db'], products: TEST_PRODUCTS, applyCodes: vi.fn(), publicKey: keys.publicKey, storeId: WAFFO_STORE, mode: 'test' } satisfies WaffoWebhookDeps

function complaint(type: 'created' | 'updated' | 'message_received', over: Record<string, unknown> = {}) {
  const id = 'DSP_test1'
  return {
    id, timestamp: '2026-12-22T02:00:01.234Z', eventType: `dispute.${type}`, eventId: type === 'created' ? id : `${id}-${type}`, storeId: WAFFO_STORE, storeName: 'Shotviva test', mode: 'test',
    data: {
      dispute: {
        disputeId: id, source: 'wechat', status: 'open', escalated: false, category: null, reason: 'Item not received', description: 'private words', respondBy: '2026-12-25T02:00:00.000Z',
        paymentId: 'PAY_test1', orderId: 'ORD_test1', buyerEmail: 'buyer@example.test', amount: '19.90', currency: 'USD', pspDisputeId: null, ...over,
      },
    },
  }
}

async function deliver(event: unknown) {
  const body = JSON.stringify(event)
  return handleWaffoWebhook(deps, { body, signature: signWaffo(body, keys.privateKey) })
}

beforeEach(() => vi.clearAllMocks())

describe('buyer complaints', () => {
  it('a new one alerts the Owner with the deadline, and touches no payment, credit or account', async () => {
    expect(await deliver(complaint('created'))).toEqual({ status: 200, body: { received: true, outcome: 'complaint_alerted' } })
    expect(notifyOwner).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      kind: 'waffo_complaint', stage: 'created', complaintId: 'DSP_test1', wechat: true, respondBy: '2026-12-25T02:00:00.000Z', waffoPaymentId: 'PAY_test1', amount: { cents: 1990, currency: 'usd' },
    }))
    expect(JSON.stringify(notifyOwner.mock.calls)).not.toMatch(/private words|buyer@example/)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('a new message, a reopened and an escalated complaint alert; other status changes do not', async () => {
    await deliver(complaint('message_received', { message: { messageId: 'DMSG_1', authorType: 'buyer', body: 'private words' } }))
    await deliver(complaint('updated', { status: 'open', previousStatus: 'resolved' }))
    await deliver(complaint('updated', { status: 'closed', previousStatus: 'open', escalated: true }))
    expect(notifyOwner.mock.calls.map(([alert]) => alert.stage)).toEqual(['message', 'reopened', 'escalated'])
    for (const status of ['waiting_buyer', 'pending_refund', 'resolved', 'closed']) {
      expect((await deliver(complaint('updated', { status, previousStatus: 'open' }))).body.outcome).toBe('complaint_noted')
    }
    expect(notifyOwner).toHaveBeenCalledTimes(3)
  })

  it('odd or missing fields still alert', async () => {
    expect((await deliver({ ...complaint('created'), data: {} })).status).toBe(200)
    expect(notifyOwner).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ complaintId: 'DSP_test1', respondBy: null, amount: null }))
  })
})
