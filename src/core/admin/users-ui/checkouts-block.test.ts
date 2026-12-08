import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { AdminCheckoutAttempt, UserCheckouts } from '../orders/unfinished'
import { unknownIdentity } from '../user-identity/types'
import { CheckoutsBlock, PaymentSummary } from './checkouts-block'
import { LedgerTable } from './user-tables'

const USER = '029febaf-8bfe-4c5c-8ef5-282dcf82c84a'
const ADMIN = '44444444-4444-4444-8444-444444444444'

const attempt = (token: string, status: AdminCheckoutAttempt['status'], laterPaid = false): AdminCheckoutAttempt => ({
  waffo: null,
  token,
  createdAt: '2026-12-08T02:05:00Z',
  userId: USER,
  user: unknownIdentity(USER),
  productId: 'pack_s',
  netCents: 990,
  channel: 'waffo',
  method: 'alipay',
  form: 'one_time',
  locale: 'zh',
  inWechat: false,
  sessionId: null,
  status,
  laterPaid,
  images: 0,
  minutesFromSignup: 3,
})

const checkouts: UserCheckouts = {
  attempts: [attempt('11111111-1111-4111-8111-111111111111', 'paid'), attempt('22222222-2222-4222-8222-222222222222', 'expired', true), attempt('33333333-3333-4333-8333-333333333333', 'open')],
  payments: 1,
  unfinished: 2,
  lastAt: '2026-12-08T02:05:00Z',
}

describe('付款与订阅: the person’s checkouts', () => {
  it('lists each checkout in Beijing time with product, price, channel, method and the list’s status words', () => {
    const html = renderToStaticMarkup(createElement(CheckoutsBlock, { checkouts }))
    expect(html).toContain('发起支付（最近 3 次，含已付款）')
    expect(html).toContain('2026-12-08 10:05')
    expect(html).toContain('pack_s')
    expect(html).toContain('$9.90 · 单笔')
    expect(html).toContain('Waffo')
    expect(html).toContain('支付宝')
    for (const word of ['已付款', '已过期未付', '之后已付', '付款页未过期']) expect(html).toContain(word)
  })

  it('says when there are none, and when the read failed', () => {
    expect(renderToStaticMarkup(createElement(CheckoutsBlock, { checkouts: { ...checkouts, attempts: [] } }))).toContain('还没有发起过付款。')
    expect(renderToStaticMarkup(createElement(CheckoutsBlock, { checkouts: null }))).toContain('发起支付记录没读到')
  })
})

describe('概览: payment summary', () => {
  it('counts payments and unfinished checkouts and names the latest', () => {
    const html = renderToStaticMarkup(createElement(PaymentSummary, { checkouts, onTab: () => {} }))
    expect(html).toContain('付款成功 1 笔 · 发起未完成 2 次 · 最近发起 2026-12-08 10:05')
    expect(html).toContain('看付款与订阅 →')
  })

  it('reads well for someone who never checked out', () => {
    const html = renderToStaticMarkup(createElement(PaymentSummary, { checkouts: { attempts: [], payments: 0, unfinished: 0, lastAt: null }, onTab: () => {} }))
    expect(html).toContain('付款成功 0 笔 · 发起未完成 0 次 · 从没发起过付款')
  })
})

describe('积分流水: the operator', () => {
  it('names the admin who adjusted credits as a person, not a raw id', () => {
    const entry = { id: '1', createdAt: '2026-12-08T02:05:00Z', pool: 'paid' as const, kind: 'admin_adjust', delta: 10, balanceAfter: 10, reason: '补偿', actor: { ...unknownIdentity(ADMIN), email: 'ops@example.test', role: 'admin' as const } }
    const html = renderToStaticMarkup(createElement(LedgerTable, { entries: [entry] }))
    expect(html).toContain('补偿')
    expect(html).toContain('操作人')
    expect(html).toContain('ops@example.test')
    expect(html).toContain(`href="/admin/users?user=${ADMIN}"`)
    expect(html).not.toContain(`操作人 ${ADMIN}`)
  })
})
