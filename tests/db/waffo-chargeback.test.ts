import type { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { notifyOwner } from '@/core/alerts'
import { captureAlert } from '@/core/analytics/capture-error'
import { listDisputes } from '@/core/admin'
import { paymentCodeEffects } from '@/core/billing'
import type { StripeApi } from '@/core/billing/stripe'
import { handleWaffoWebhook, type WaffoWebhookDeps } from '@/core/billing/waffo'
import { site } from '@/site/site.config'

import { WAFFO_STORE, chargeback, chargebackId, orderCompleted, paymentId, signWaffo, waffoKeys } from '../fakes/waffo'
import { connectAdmin, createUser, profileOf } from './helpers'
import { anonSupabase, serviceSupabase } from './supabase-env'

// ARCHITECTURE §6.3 「Waffo 拒付」: chargeback.filed / .updated through the real webhook and
// record_waffo_chargeback (2082). Credits are taken once, given back once when we win, whatever
// the order or number of deliveries.

vi.mock('@/core/alerts', async (original) => ({ ...(await original<typeof import('@/core/alerts')>()), notifyOwner: vi.fn() }))
vi.mock('@/core/analytics/capture-error', async (original) => ({ ...(await original<typeof import('@/core/analytics/capture-error')>()), captureAlert: vi.fn(), captureError: vi.fn() }))

let db: Client
let deps: WaffoWebhookDeps
const keys = waffoKeys()

beforeAll(async () => { db = await connectAdmin() })
afterAll(async () => { await db.end() })
beforeEach(() => {
  const admin = serviceSupabase()
  deps = { db: admin, applyCodes: paymentCodeEffects(admin, site.growth.invite), products: site.billing.products, publicKey: keys.publicKey, storeId: WAFFO_STORE, mode: 'test' }
})

async function deliver(event: unknown) {
  const body = JSON.stringify(event)
  const result = await handleWaffoWebhook(deps, { body, signature: signWaffo(body, keys.privateKey) })
  return result.status === 200 ? result.body.outcome : result.status
}

// A paid membership month (50 credits), its alerts already out of the way.
async function sale() {
  const userId = await createUser(db)
  const event = orderCompleted({ userId, productId: 'starter_monthly' })
  await deliver(event)
  vi.mocked(notifyOwner).mockClear()
  vi.mocked(captureAlert).mockClear()
  return { userId, pay: event.eventId }
}

const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString()
const credits = async (userId: string) => (await profileOf(db, userId)).credits
const banned = async (userId: string) => (await db.query('select banned_at from profiles where id=$1', [userId])).rows[0].banned_at !== null
const cases = async (pay: string) => (await db.query(
  'select stripe_dispute_id id, closed_status closed, waffo_status status, credits_clawed_back taken, credits_restored restored from payment_disputes where stripe_charge_id=$1 order by created_at', [pay])).rows
const alerts = () => vi.mocked(notifyOwner).mock.calls.map(([alert]) => alert)

describe('one case', () => {
  it('filed: takes the credits back, bans the buyer and tells the Owner once; a redelivery changes nothing', async () => {
    const { userId, pay } = await sale()
    const filed = chargeback({ paymentId: pay, status: 'ACTION_REQUIRED' })
    expect(await deliver(filed)).toBe('opened')
    expect(await deliver(filed)).toBe('stale')
    expect(await credits(userId)).toBe(0)
    expect(await banned(userId)).toBe(true)
    expect(alerts()).toEqual([expect.objectContaining({
      kind: 'dispute_opened', disputeId: filed.id, userId, productId: 'starter_monthly', amount: { cents: 2149, currency: 'usd' },
      credits: { clawedBack: 50, shortfall: 0 }, waffo: { stage: 'filed', dueBy: filed.data.chargeback.deadline, autoBanned: true },
    })])
    expect((await db.query('select status from payments where waffo_payment_id=$1', [pay])).rows[0].status).toBe('disputed')
  })

  it('won: gives the credits back once', async () => {
    const { userId, pay } = await sale()
    const caseId = chargebackId()
    await deliver(chargeback({ caseId, paymentId: pay, status: 'ACTION_REQUIRED', timestamp: minutes(-9) }))
    expect(await deliver(chargeback({ caseId, paymentId: pay, status: 'UNDER_REVIEW', updated: true, timestamp: minutes(-8) }))).toBe('updated')
    const won = chargeback({ caseId, paymentId: pay, status: 'WON', updated: true, timestamp: minutes(-7) })
    expect(await deliver(won)).toBe('won')
    expect(await deliver(won)).toBe('stale')
    expect(await credits(userId)).toBe(50)
    expect(alerts().map((a) => a.kind)).toEqual(['dispute_opened', 'dispute_closed'])
    expect(alerts()[1]).toMatchObject({ won: true, creditsReturned: 50 })
    // The bank turns a case we had won: reported, credits untouched.
    expect(await deliver(chargeback({ caseId, paymentId: pay, status: 'LOST', updated: true, timestamp: minutes(-6) }))).toBe('reversed')
    expect(await credits(userId)).toBe(50)
    expect(alerts()[2]).toMatchObject({ kind: 'dispute_opened', waffo: { stage: 'reversed' } })
  })

  it('lost, then reopened and won: credits come back only at the end', async () => {
    const { userId, pay } = await sale()
    const caseId = chargebackId()
    await deliver(chargeback({ caseId, paymentId: pay, status: 'ACTION_REQUIRED', timestamp: minutes(-9) }))
    expect(await deliver(chargeback({ caseId, paymentId: pay, status: 'EXPIRED', updated: true, timestamp: minutes(-8) }))).toBe('lost')
    expect(await credits(userId)).toBe(0)
    await deliver(chargeback({ caseId, paymentId: pay, status: 'UNDER_REVIEW', updated: true, timestamp: minutes(-7) }))
    expect(await cases(pay)).toMatchObject([{ closed: null, taken: 50 }])
    expect(await deliver(chargeback({ caseId, paymentId: pay, status: 'WON', updated: true, timestamp: minutes(-6) }))).toBe('won')
    expect(await credits(userId)).toBe(50)
  })

  it('out of order: an update opens the case, and the older filing is then stale', async () => {
    const { userId, pay } = await sale()
    const caseId = chargebackId()
    expect(await deliver(chargeback({ caseId, paymentId: pay, status: 'UNDER_REVIEW', updated: true, timestamp: minutes(-5) }))).toBe('opened')
    expect(await deliver(chargeback({ caseId, paymentId: pay, status: 'ACTION_REQUIRED', timestamp: minutes(-9) }))).toBe('stale')
    expect(await cases(pay)).toMatchObject([{ status: 'UNDER_REVIEW', taken: 50 }])
    expect(await credits(userId)).toBe(0)
  })

  it('an unknown status keeps the case open and says so', async () => {
    const { userId, pay } = await sale()
    expect(await deliver(chargeback({ paymentId: pay, status: 'SOMETHING_NEW', amount: null, currency: null, cycle: null, deadline: null }))).toBe('opened')
    expect(await credits(userId)).toBe(0)
    expect(vi.mocked(captureAlert).mock.calls.map(([, message]) => message)).toContain('Waffo chargeback status not known: SOMETHING_NEW')
    // No amount on the event: the payment's own.
    expect(alerts()[0]).toMatchObject({ amount: { cents: 2149, currency: 'usd' } })
  })

  it('two deliveries at once open one case and take the credits once', async () => {
    const { userId, pay } = await sale()
    const filed = chargeback({ paymentId: pay, status: 'ACTION_REQUIRED' })
    const outcomes = await Promise.all([deliver(filed), deliver(filed), deliver(filed)])
    expect(outcomes.toSorted()).toEqual(['opened', 'stale', 'stale'])
    expect(await credits(userId)).toBe(0)
    expect(await cases(pay)).toMatchObject([{ taken: 50 }])
  })
})

describe('the second cycle', () => {
  it('as a case of its own takes over: the credits follow it, and only its result returns them', async () => {
    const { userId, pay } = await sale()
    const first = chargebackId()
    const second = chargebackId()
    await deliver(chargeback({ caseId: first, paymentId: pay, status: 'ACTION_REQUIRED', timestamp: minutes(-9) }))
    expect(await deliver(chargeback({ caseId: second, paymentId: pay, cycle: 'SECOND_CYCLE', status: 'ACTION_REQUIRED', timestamp: minutes(-8) }))).toBe('opened')
    expect(await cases(pay)).toMatchObject([{ id: first, closed: 'warning_closed', taken: 0 }, { id: second, closed: null, taken: 50 }])
    expect(await credits(userId)).toBe(0)
    // Late news of the first cycle no longer decides anything.
    expect(await deliver(chargeback({ caseId: first, paymentId: pay, status: 'LOST', updated: true, timestamp: minutes(-7) }))).toBe('superseded')
    expect(await deliver(chargeback({ caseId: second, paymentId: pay, cycle: 'SECOND_CYCLE', status: 'WON', updated: true, timestamp: minutes(-6) }))).toBe('won')
    expect(await credits(userId)).toBe(50)
    expect(alerts().map((a) => a.kind)).toEqual(['dispute_opened', 'dispute_opened', 'dispute_closed'])
  })

  it('after a lost first cycle still returns the credits when it is won', async () => {
    const { userId, pay } = await sale()
    const first = chargebackId()
    await deliver(chargeback({ caseId: first, paymentId: pay, status: 'ACTION_REQUIRED', timestamp: minutes(-9) }))
    await deliver(chargeback({ caseId: first, paymentId: pay, status: 'LOST', updated: true, timestamp: minutes(-8) }))
    const second = chargebackId()
    await deliver(chargeback({ caseId: second, paymentId: pay, cycle: 'SECOND_CYCLE', status: 'ACTION_REQUIRED', timestamp: minutes(-7) }))
    expect(await credits(userId)).toBe(0)
    await deliver(chargeback({ caseId: second, paymentId: pay, cycle: 'SECOND_CYCLE', status: 'WON', updated: true, timestamp: minutes(-6) }))
    expect(await credits(userId)).toBe(50)
  })

  it('on the same case is told to the Owner again', async () => {
    const { userId, pay } = await sale()
    const caseId = chargebackId()
    await deliver(chargeback({ caseId, paymentId: pay, status: 'ACTION_REQUIRED', timestamp: minutes(-9) }))
    expect(await deliver(chargeback({ caseId, paymentId: pay, cycle: 'SECOND_CYCLE', status: 'ACTION_REQUIRED', timestamp: minutes(-8) }))).toBe('updated')
    expect(alerts().at(-1)).toMatchObject({ waffo: { stage: 'second_cycle' } })
    expect(await cases(pay)).toMatchObject([{ closed: null, taken: 50 }])
    expect(await credits(userId)).toBe(0)
  })
})

describe('a payment we do not have', () => {
  it('before its order.completed: linked when the payment lands, credits taken then', async () => {
    const userId = await createUser(db)
    const pay = paymentId()
    expect(await deliver(chargeback({ paymentId: pay, status: 'ACTION_REQUIRED' }))).toBe('opened')
    await deliver(orderCompleted({ userId, productId: 'starter_monthly', eventId: pay }))
    expect(await credits(userId)).toBe(0)
    expect(await cases(pay)).toMatchObject([{ taken: 50 }])
  })

  it('no payment named: no row, the Owner is asked to match it', async () => {
    vi.mocked(notifyOwner).mockClear()
    const event = chargeback({ paymentId: null, status: 'ACTION_REQUIRED' })
    expect(await deliver(event)).toBe('unknown_payment')
    expect((await db.query('select 1 from payment_disputes where stripe_dispute_id=$1', [event.id])).rows).toEqual([])
    expect(alerts()).toEqual([expect.objectContaining({ kind: 'dispute_opened', waffo: expect.objectContaining({ stage: 'unmatched' }) })])
  })
})

it('the admin page lists the case with Waffo’s state and the buyer’s product', async () => {
  const { pay } = await sale()
  const filed = chargeback({ paymentId: pay, status: 'ACTION_REQUIRED' })
  await deliver(filed)
  const stripe = { disputes: { list: async () => ({ data: [] }) } } as unknown as StripeApi
  const { items } = await listDisputes({ db: serviceSupabase(), stripe }, null)
  expect(items.find((i) => i.stripe_dispute_id === filed.id)).toMatchObject({
    product_id: 'starter_monthly', responder: 'shotviva', live: { status: 'needs_response', open: true, dueBy: new Date(filed.data.chargeback.deadline ?? '') },
  })
})

it('clients can call neither function', async () => {
  const anon = anonSupabase()
  expect((await anon.rpc('admin_waffo_dispute_states', { p_ids: [] })).error).not.toBeNull()
  const args = { p_case_id: 'CHB_1', p_payment_ref: 'PAY_1', p_cycle: null, p_status: 'WON', p_outcome: 'won', p_event_at: minutes(0), p_amount: 1, p_currency: 'usd', p_reason: 'x', p_due_by: null }
  expect((await anon.rpc('record_waffo_chargeback', args)).error).not.toBeNull()
})
