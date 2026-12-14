import { describe, expect, it } from 'vitest'

import type { UserExtras, UserPayment } from '../users/detail-types'
import { overviewFlags } from './overview-flags'

const payment = (over: Partial<UserPayment>): UserPayment => ({
  id: '1', createdAt: '2026-12-01T00:00:00Z', productId: 'p', channel: 'stripe', providerId: null, chargeId: null,
  amountTotal: 0, amountTax: 0, amountRefunded: 0, currency: 'usd', method: 'card', status: 'paid',
  creditsClawedBack: 0, clawbackShortfall: 0, ...over,
})

const extras = (over: Partial<UserExtras> = {}): UserExtras => ({
  codeHistory: { inviterId: null, inviteCode: null, blockedInvite: null, campaigns: { items: [], nextCursor: null }, paged: false } as unknown as UserExtras['codeHistory'],
  signupIp: null, signupOrigin: { geo: null, touch: null }, payments: [], checkouts: null, subscription: { tier: null, subscriptions: [] }, graylum: null, sameIp: [], requests: [],
  identityRefusals: { total: 0, last24h: 0, flagged: false }, identity: null, contactEmail: null, ...over,
})

describe('概览 pending flags', () => {
  it('is empty for a quiet account', () => {
    expect(overviewFlags({ extras: extras() })).toEqual([])
  })

  it('counts payments with a shortfall or a dispute, pointing at 付款与订阅', () => {
    const payments = [payment({ clawbackShortfall: 40 }), payment({ status: 'disputed' }), payment({ status: 'disputed', clawbackShortfall: 5 }), payment({})]
    expect(overviewFlags({ extras: extras({ payments }) })).toEqual([
      { kind: 'shortfall', count: 2, tab: 'payments' },
      { kind: 'disputed', count: 2, tab: 'payments' },
    ])
  })

  it('flags refusals only past the threshold, and a refused invite code, pointing at 其他', () => {
    expect(overviewFlags({ extras: extras({ identityRefusals: { total: 2, last24h: 2, flagged: false } }) })).toEqual([])
    const blocked = { ...extras().codeHistory, blockedInvite: { code: 'X', inviterId: null, status: 'blocked_same_ip', retries: false } } as unknown as UserExtras['codeHistory']
    expect(overviewFlags({ extras: extras({ identityRefusals: { total: 4, last24h: 3, flagged: true }, codeHistory: blocked }) })).toEqual([
      { kind: 'refusals', count: 3, tab: 'other' },
      { kind: 'blockedInvite', tab: 'other' },
    ])
  })
})
