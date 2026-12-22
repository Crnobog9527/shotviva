import { describe, expect, it } from 'vitest'

import type { OwnerAlert } from './alert-kinds'
import { alertPolicy } from './alert-kinds'
import { renderAlert, type RenderContext } from './templates'

const USER = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b'
const TICKET = '0b1c2d3e-4f50-4a6b-8c7d-8e9f0a1b2c3d'
const usd = (cents: number) => ({ cents, currency: 'usd' })
const ctx: RenderContext = { who: 'j***@gmail.com', origin: 'https://shotviva.com', testSite: false }

const text = (alert: OwnerAlert, over: Partial<RenderContext> = {}) => {
  const { sentence, link } = renderAlert(alert, { ...ctx, ...over })
  return `${sentence}\n${link}`
}

const refund = (over: Partial<Extract<OwnerAlert, { kind: 'refund' }>> = {}): OwnerAlert => ({
  kind: 'refund',
  channel: 'stripe',
  refundId: 'ch_1',
  userId: USER,
  productId: 'pro_monthly',
  amount: usd(4990),
  refunded: usd(4990),
  credits: null,
  ...over,
})

// Every message the Owner can receive, in full: these strings are the copy (T72).
describe('renderAlert', () => {
  it('refund: amount, product and masked user; credits from T71 when known, otherwise 「见后台」', () => {
    expect(text(refund())).toBe(
      `【退款】j***@gmail.com 的 Pro 月付退款 $49.90，积分处理见后台。\n去后台看：https://shotviva.com/admin/users/${USER}`,
    )
    expect(text(refund({ credits: { clawedBack: 135, shortfall: 0 } }))).toContain('退款 $49.90，已自动扣回 135 积分。')
    expect(text(refund({ refunded: usd(2000), credits: { clawedBack: 20, shortfall: 34 } }))).toContain(
      'Pro 月付退款 $20.00（这笔共付 $49.90，部分退款），已扣回 20 积分，还差 34 积分没扣回（已被用掉）。',
    )
    expect(text(refund({ productId: 'pack_s', credits: { clawedBack: 0, shortfall: 0 } }))).toContain('S 积分包退款 $49.90，没有要扣回的积分。')
  })

  it('Waffo refund: the payment total when the refunded amount is unknown; orders page when the payment is unknown', () => {
    expect(text(refund({ channel: 'waffo', refunded: null }))).toContain('Pro 月付有一笔退款（这笔付了 $49.90），积分处理见后台。')
    expect(text(refund({ refunded: null, amount: null, productId: null, userId: null }), { who: null })).toBe(
      '【退款】一位用户 的 一笔付款有一笔退款，积分处理见后台。\n去后台看：https://shotviva.com/admin/orders',
    )
  })

  it('dispute opened and closed', () => {
    const base = { userId: USER, productId: 'starter_monthly', amount: usd(1990), disputeId: 'dp_1' }
    expect(text({ kind: 'dispute_opened', ...base, credits: null })).toBe(
      `【拒付】j***@gmail.com 向银行投诉了 Starter 月付 $19.90 这笔扣款，积分处理见后台。请尽快到 Stripe 后台提交证据。\n去后台看：https://shotviva.com/admin/users/${USER}`,
    )
    expect(text({ kind: 'dispute_closed', ...base, won: true, creditsReturned: 50 })).toContain(
      '【拒付结果】j***@gmail.com 的 Starter 月付 $19.90 的拒付我们赢了，钱回到我们这边，已还回 50 积分。',
    )
    expect(text({ kind: 'dispute_closed', ...base, won: false, creditsReturned: null })).toContain('拒付我们输了，钱退给了用户，扣回的积分不再还回。')
  })

  it('T82: a dispute with its evidence drafted links the 拒付 page with deadline, ban and what to do', () => {
    const base = { userId: USER, productId: 'pro_monthly', amount: usd(4990), disputeId: 'du_1', credits: null }
    const evidence = { dueBy: '2026-11-18T15:59:00Z', responder: 'shotviva' as const, autoBanned: true, draft: 'staged' as const }
    expect(text({ kind: 'dispute_opened', ...base, evidence })).toBe(
      '【拒付】j***@gmail.com 向银行投诉了 Pro 月付 $49.90 这笔扣款，积分处理见后台。账号已自动封禁。申诉证据已整理成草稿，请到后台检查后提交，截止北京时间 11月18日 23:59。\n去后台看：https://shotviva.com/admin/disputes/view?id=du_1',
    )
    expect(text({ kind: 'dispute_opened', ...base, evidence: { ...evidence, responder: 'stripe', autoBanned: false } })).toContain('这笔由 Stripe 应诉（Managed Payments），证据草稿已存给 Stripe 参考，不用你提交')
    expect(text({ kind: 'dispute_opened', ...base, evidence: { ...evidence, draft: 'failed' } })).toContain('证据草稿这次没能存到 Stripe（Stripe 重发通知时会自动重试）')
    expect(text({ kind: 'dispute_due_soon', userId: USER, productId: 'pack_s', amount: usd(990), disputeId: 'du_2', dueBy: '2026-11-18T15:59:00Z' })).toBe(
      '【拒付快到期】j***@gmail.com 的 S 积分包 $9.90 拒付还没提交申诉，截止北京时间 11月18日 23:59，只剩不到 3 天。\n去后台看：https://shotviva.com/admin/disputes/view?id=du_2',
    )
  })

  it('payment that did not land, and other payment notices that failed', () => {
    const failed = { kind: 'payment_failed', channel: 'stripe', eventId: 'evt_1', userId: USER } as const
    expect(text({ ...failed, step: 'purchase', productId: 'starter_monthly', amount: usd(1990) })).toBe(
      '【付款没到账】一笔 $19.90 的 Starter 月付没能自动到账（Stripe），请到后台订单页处理。\n去后台看：https://shotviva.com/admin/orders',
    )
    expect(text({ ...failed, step: 'renewal', productId: null, amount: usd(4990) })).toContain('一笔 $49.90 的续费没能自动到账（Stripe）')
    expect(text({ ...failed, channel: 'waffo', step: 'purchase', productId: null, amount: null })).toContain('一笔付款没能自动到账（Waffo）')
    expect(text({ ...failed, step: 'subscription', productId: null, amount: null })).toContain(
      '【付款通知出错】Stripe 发来的一条订阅状态更新没能处理，Stripe 会自动重发；如果一直失败，请到后台订单页看看。',
    )
  })

})

describe('renderAlert: operations', () => {
  it('generation failure spike', () => {
    expect(text({ kind: 'generation_spike', failed: 7, total: 20, windowMinutes: 60 })).toBe(
      '【出图失败偏多】过去 60 分钟有 7 张图没生成出来（共 20 张，失败 35%），失败的积分会自动退回，可能是出图服务出了问题。\n去后台看：https://shotviva.com/admin/jobs?status=failed',
    )
  })

  it('generation failure spike names the main reason and line', () => {
    const mix = { reason: 'truncated_body', reasonCount: 6, provider: '542260e3-299a-4b3d-b1fd-52f6bac1ff3e/doubao-seedream-5-5-261028', providerCount: 7 }
    expect(text({ kind: 'generation_spike', failed: 7, total: 20, windowMinutes: 60, mix })).toContain(
      '最多的原因：图回传中途断开 6 张，最多的线路：doubao-seedream-5-5-261028（线路 542260e3） 7 张。',
    )
    expect(text({ kind: 'generation_spike', failed: 7, total: 20, windowMinutes: 60, mix: { ...mix, reason: 'network_ECONNRESET', provider: null } }))
      .toContain('最多的原因：网络连接失败 ECONNRESET 6 张。')
  })

  it('tickets: new and follow-up, refund requests tagged', () => {
    const ticket = { kind: 'ticket', ticketId: TICKET, userId: USER, pending: null } as const
    expect(text({ ...ticket, reply: false, ticketType: 'refund' })).toBe(
      `【新工单·退款申请】j***@gmail.com 提交了一张「申请退款」工单，等你回复。\n去后台看：https://shotviva.com/admin/tickets/${TICKET}`,
    )
    expect(text({ ...ticket, reply: true, ticketType: 'image_issue' })).toContain('【工单回复】j***@gmail.com 在「出图问题」工单里补充了新消息。')
    expect(text({ ...ticket, reply: true, ticketType: 'refund', pending: 4 })).toContain('【工单回复·退款申请】j***@gmail.com 在「申请退款」工单里有 4 条新消息还没回复。')
    expect(text({ ...ticket, reply: false, ticketType: null })).toContain('提交了一张「其他」工单')
  })

  it('old subscription not cancelled after an upgrade', () => {
    expect(text({ kind: 'subscription_cancel_failed', userId: USER, channel: 'stripe', productId: 'starter_monthly', subscriptionRef: 'sub_1' })).toBe(
      `【旧订阅没取消】j***@gmail.com 升级后，原来的 Starter 月付 订阅没能自动取消，下个周期还会扣费，请到 Stripe 后台手动取消。\n去后台看：https://shotviva.com/admin/users/${USER}`,
    )
    expect(text({ kind: 'subscription_cancel_failed', userId: USER, channel: null, productId: null, subscriptionRef: null })).toContain(
      '升级付款成功了，但系统没读到原来的订阅，请到后台确认有没有要手动取消的。',
    )
  })

  it('a refunded membership whose subscription would not cancel (T71)', () => {
    expect(text({ kind: 'subscription_cancel_failed', userId: USER, channel: 'waffo', productId: 'pro_monthly', subscriptionRef: 'ORD_1', cause: 'refund' })).toBe(
      `【订阅没取消】j***@gmail.com 的 Pro 月付 已退款，但这笔的订阅没能自动取消，下个周期还会扣费，请到 Waffo 后台手动取消。\n去后台看：https://shotviva.com/admin/users/${USER}`,
    )
  })

  it('a new business inquiry (T86): company, volume and uses, no email or phone, the admin link', () => {
    const inquiry = { kind: 'business_inquiry', inquiryId: TICKET, company: '  Acme   Foods ', volume: '500_2000', uses: ['ecommerce', 'social'] } as const
    expect(text(inquiry)).toBe(
      `【新企业咨询】「Acme Foods」想合作，每月预计出图 500–2,000 张，用途：电商商品图、社交媒体内容。请到后台查看联系方式并跟进。\n去后台看：https://shotviva.com/admin/inquiries/${TICKET}`,
    )
    expect(text({ ...inquiry, company: 'x'.repeat(60) })).toContain(`「${'x'.repeat(40)}…」`)
  })

  it('marks the test site, and puts no ids, codes or event names in the sentence', () => {
    const { sentence } = renderAlert(refund(), { ...ctx, origin: 'https://validation.example', testSite: true })
    expect(sentence.startsWith('（测试站）【退款】')).toBe(true)
    expect(sentence).not.toMatch(/ch_1|pro_monthly|evt_|charge\.|[0-9a-f]{8}-/)
  })
})

describe('renderAlert: payment received', () => {
  it('payment received: buyer, product, USD amount, method and the orders link; a renewal says so', () => {
    const paid = { kind: 'payment_received', channel: 'stripe', ref: 'cs_live_a1B2', userId: USER, productId: 'starter_monthly', amount: usd(1990), method: 'wechat_pay', renewal: false } as const
    expect(text(paid)).toBe('【收到付款】j***@gmail.com 买了 Starter 月付，$19.90（微信支付）。\n去后台看：https://shotviva.com/admin/orders')
    expect(text({ ...paid, renewal: true, method: 'card' })).toContain('【收到续费】j***@gmail.com 的 Starter 月付 自动续费 $19.90（银行卡）。')
    expect(text({ ...paid, productId: 'unlisted', amount: { cents: 1500, currency: 'eur' } }, { who: null })).toContain('一位用户 付了 15.00 EUR（微信支付）。')
    // No payment ref, user id or full contact in the text.
    expect(text(paid)).not.toMatch(/cs_live|[0-9a-f]{8}-|wechat_pay/)
  })

  it('zero-decimal currencies (JPY, KRW) are not divided by 100, in every alert that shows an amount', () => {
    const yen = { cents: 3000, currency: 'jpy' }
    const paid = { kind: 'payment_received', channel: 'stripe', ref: 'cs_1', userId: USER, productId: 'starter_monthly', amount: yen, method: 'card', renewal: false } as const
    expect(text(paid)).toContain('，3000 JPY（银行卡）。')
    expect(text({ ...paid, amount: { cents: 1990, currency: 'USD' } })).toContain('$19.90')
    expect(text(refund({ amount: yen, refunded: { cents: 1500, currency: 'krw' } }))).toContain('退款 1500 KRW（这笔共付 3000 JPY，部分退款）')
    expect(text({ kind: 'payment_failed', channel: 'stripe', eventId: 'evt_1', step: 'purchase', userId: USER, productId: 'starter_monthly', amount: yen })).toContain('一笔 3000 JPY 的')
  })

  it('payment received: one key per payment, money-class, so a redelivery never alerts twice', () => {
    const paid = { kind: 'payment_received', channel: 'waffo', ref: 'PAY_1', userId: USER, productId: 'pro_monthly', amount: usd(4990), method: 'card', renewal: false } as const
    expect(alertPolicy(paid)).toEqual({ key: 'payment_received:waffo:PAY_1', money: true })
    expect(alertPolicy({ ...paid })).toEqual(alertPolicy(paid))
    expect(alertPolicy({ ...paid, channel: 'stripe' }).key).not.toBe(alertPolicy(paid).key)
  })
})

describe('a Waffo chargeback', () => {
  it('says to answer at Waffo, by when, and never to refund as well', () => {
    const base = { userId: USER, productId: 'starter_monthly', amount: usd(1990), disputeId: 'CHB_1', credits: { clawedBack: 50, shortfall: 0 } }
    const filed = text({ kind: 'dispute_opened', ...base, waffo: { stage: 'filed', dueBy: '2026-11-18T15:59:00Z', autoBanned: true } })
    expect(filed).toContain('（Waffo），已自动扣回 50 积分。账号已自动封禁。请到 Waffo 后台的 Risk 页面选择申诉或接受，截止北京时间 11月18日 23:59。不要再给这笔退款，否则会赔两次')
    expect(filed).toContain('/admin/disputes/view?id=CHB_1')
    expect(filed).not.toContain('Stripe')
    expect(text({ kind: 'dispute_opened', ...base, waffo: { stage: 'reversed', dueBy: null, autoBanned: false } })).toContain('之前还回的积分没有再扣')
    const unmatched = text({ kind: 'dispute_opened', ...base, userId: null, credits: null, waffo: { stage: 'unmatched', dueBy: null, autoBanned: false } })
    expect(unmatched).toContain('需要手动处理')
    expect(unmatched).toContain('/admin/orders')
  })
})

describe('a buyer complaint at Waffo', () => {
  const base = { kind: 'waffo_complaint' as const, complaintId: 'DSP_1', eventId: 'DSP_1', wechat: true, respondBy: '2026-11-18T15:59:00Z', waffoPaymentId: 'PAY_1', userId: USER, productId: 'starter_monthly', amount: usd(1990) }

  it('says where to answer and by when', () => {
    const created = text({ ...base, stage: 'created' })
    expect(created).toContain('Starter 月付 $19.90 这笔付款发起了投诉（微信支付）。请到 Waffo 后台的 Risk 页面回复，截止北京时间 11月18日 23:59。')
    expect(created).toContain('积分和账号都没有动')
    expect(text({ ...base, stage: 'message', respondBy: null })).toContain('的投诉有新消息（微信支付）。请到 Waffo 后台的 Risk 页面回复。')
    expect(text({ ...base, stage: 'escalated' })).not.toContain('回复')
  })
})
