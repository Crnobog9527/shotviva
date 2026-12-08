import { createTranslator } from 'next-intl'
import { describe, expect, it } from 'vitest'

import { listedMethods, methodLabel, methodNote, planFinePrint, preselectedMethod, wechatCapNote, type PaywallMessage } from '@/core/billing/paywall'
import { CHECKOUT_METHODS, offeredMethods } from '@/core/billing/stripe'
import type { PaymentChannel } from '@/core/config'
import { pricingFaq } from '@/site/content'
import messages from '@/site/messages/en.json'
import zhMessages from '@/site/messages/zh.json'

// ARCHITECTURE §6.3 (T50): on both channels a card plan renews and can be cancelled, Alipay buys
// one period that does not renew, packs are one-time. The card group takes Apple Pay and Google Pay
// on both channels, plans included (Owner 2026-11-25).
const t = createTranslator({ locale: 'en', messages, namespace: 'paywall' }) as unknown as (
  key: string,
  values?: Record<string, unknown>,
) => string
const say = (msg: PaywallMessage) => t(msg.key, msg.values)

const PERIODS = ['month', 'year'] as const

function paywallLines(channel: PaymentChannel): string[] {
  const lines: string[] = []
  for (const method of CHECKOUT_METHODS) {
    lines.push(say(methodLabel(channel, method)))
    for (const period of PERIODS) {
      for (const kind of ['plan', 'pack'] as const) lines.push(say(methodNote(channel, { kind, method, period })))
      lines.push(say(planFinePrint(channel, { method, period, price: '$19.90' })))
    }
  }
  return lines
}

describe('method picker order and starting pick', () => {
  // Owner 2026-12-08: mainland buyers tapped through the picker and paid with the card listed first,
  // which often failed. zh pages list 支付宝 / 微信支付 first and open on it; English pages are unchanged.
  const picker = (channel: PaymentChannel, locale: string) => {
    const offered = offeredMethods(channel, locale)
    return { listed: listedMethods(offered, locale), start: preselectedMethod(offered, locale) }
  }

  it('zh on Waffo: the wallet line first and picked, then the card', () => {
    expect(picker('waffo', 'zh')).toEqual({ listed: ['alipay', 'card'], start: 'alipay' })
  })

  it('zh on Stripe: the wallet line first and picked, then 中国银行卡 and 海外银行卡', () => {
    expect(picker('stripe', 'zh')).toEqual({ listed: ['alipay', 'cn_card', 'card'], start: 'alipay' })
  })

  it('English pages keep the card first and open with nothing picked, on either channel', () => {
    expect(picker('waffo', 'en')).toEqual({ listed: ['card', 'alipay'], start: null })
    expect(picker('stripe', 'en')).toEqual({ listed: ['card', 'alipay'], start: null })
  })

  it('only reorders: every offered method is still listed, and nothing else', () => {
    for (const channel of ['waffo', 'stripe'] as const) {
      for (const locale of ['zh', 'en']) {
        const offered = offeredMethods(channel, locale)
        expect([...listedMethods(offered, locale)].sort()).toEqual([...offered].sort())
      }
    }
  })

  it('a zh page without the wallet line opens on nothing rather than a card', () => {
    expect(preselectedMethod(['card'], 'zh')).toBeNull()
  })
})

describe('WeChat Pay cap note', () => {
  // Owner 2026-11-21: Waffo's WeChat Pay cap (CN¥1,000 a payment and a month) before leaving for
  // Waffo; Alipay has no cap. Only on Waffo with WeChat Pay on; over the cap the stronger line.
  it('Waffo with WeChat Pay on states the ¥1,000 cap, stronger over it; never on Stripe or with it off', () => {
    const zh = createTranslator({ locale: 'zh', messages: zhMessages, namespace: 'paywall' }) as unknown as typeof t
    expect(wechatCapNote('stripe', true, 95000)).toBeNull()
    expect(wechatCapNote('waffo', false, 95000)).toBeNull()
    const general = wechatCapNote('waffo', true, null)!
    expect(general.over).toBe(false)
    expect(say(general)).toBe('WeChat\u00a0Pay takes up to ¥1,000 per payment and per month. Above that, use Alipay (no limit) or a card.')
    expect(zh(general.key)).toBe('微信支付单笔和每月累计最多 ¥1,000，超出请用支付宝（不限额）或银行卡。')
    for (const cents of [990, 2241, 4990, 9900]) expect(wechatCapNote('waffo', true, cents)!.over).toBe(false)
    for (const cents of [19200, 48000, 95000]) {
      const over = wechatCapNote('waffo', true, cents)!
      expect(over.over).toBe(true)
      expect(say(over)).toBe("This purchase is over WeChat\u00a0Pay's ¥1,000 limit. Pay with Alipay or a card.")
      expect(zh(over.key)).toBe('这笔金额超过微信支付 ¥1,000 的限额，请用支付宝或银行卡付款。')
    }
  })

})

describe('payment copy by channel', () => {
  it('Waffo: the card plan auto-renews and can be cancelled, Alipay does not renew, no WeChat (T50)', () => {
    for (const line of paywallLines('waffo')) {
      expect(line).not.toMatch(/paywall\./)
      expect(line).not.toMatch(/wechat/i)
    }
    // A subscription's card row names the card wallets too: Waffo offers them on subscriptions.
    expect(say(methodLabel('waffo', 'card'))).toBe('Card · Apple Pay · Google Pay')
    expect(say(methodNote('waffo', { kind: 'plan', method: 'card', period: 'year' }))).toBe('Renews automatically, cancel anytime')
    expect(say(methodNote('waffo', { kind: 'plan', method: 'alipay', period: 'month' }))).toBe('One-time payment, 30 days, no auto-renew')
    expect(say(methodNote('waffo', { kind: 'pack', method: 'card', period: 'month' }))).toBe('One-time payment')
    expect(say(planFinePrint('waffo', { method: 'card', period: 'month', price: '$19.90' }))).toBe('Renews monthly at $19.90 · cancel anytime · USD')
    expect(say(planFinePrint('waffo', { method: 'alipay', period: 'year', price: '$191' }))).toBe('One-time payment for 1 year · no auto-renew · USD')
  })

  it('Stripe: the card plan still says it renews, Alipay still says one period', () => {
    expect(say(methodLabel('stripe', 'card'))).toBe('Card · Apple Pay · Google Pay')
    expect(say(methodNote('stripe', { kind: 'plan', method: 'card', period: 'month' }))).toBe('Renews automatically, cancel anytime')
    expect(say(planFinePrint('stripe', { method: 'card', period: 'year', price: '$191' }))).toBe('Renews yearly at $191 · cancel anytime · USD')
    expect(say(planFinePrint('stripe', { method: 'alipay', period: 'month', price: '$19.90' }))).toMatch(/^One-time payment for 30 days/)
    expect(say(methodNote('stripe', { kind: 'pack', method: 'card', period: 'month' }))).toBe('One-time payment')
  })

  // T73 / 2026-11-21: the channel's WeChat Pay switch (STRIPE_WECHAT_PAY, WAFFO_WECHAT_PAY) names both wallets.
  it('with WeChat Pay on, the wallet line reads Alipay / WeChat Pay on either channel', () => {
    const zh = createTranslator({ locale: 'zh', messages: zhMessages, namespace: 'paywall' }) as unknown as typeof t
    const sayZh = (msg: PaywallMessage) => zh(msg.key, msg.values)
    // No-break space keeps "WeChat Pay" whole on narrow phones.
    expect(say(methodLabel('stripe', 'alipay', true))).toBe('Alipay / WeChat\u00a0Pay')
    expect(sayZh(methodLabel('stripe', 'alipay', true))).toBe('支付宝 / 微信支付')
    expect(say(methodLabel('waffo', 'alipay', true))).toBe('Alipay / WeChat\u00a0Pay')
    expect(sayZh(methodLabel('waffo', 'alipay', true))).toBe('支付宝 / 微信支付')
    expect(say(methodLabel('waffo', 'alipay', false))).toBe('Alipay')
    // No-break spaces keep "Apple Pay" / "Google Pay" whole when the row wraps at 375.
    expect(sayZh(methodLabel('waffo', 'card'))).toBe('银行卡 · Apple\u00a0Pay · Google\u00a0Pay')
    expect(say(methodLabel('stripe', 'alipay', false))).toBe('Alipay')
    expect(say(methodLabel('stripe', 'card', true))).toBe('Card · Apple Pay · Google Pay')
    expect(sayZh(methodNote('stripe', { kind: 'plan', method: 'alipay', period: 'month' }))).toBe('一次性付款，30 天，不自动续费')
  })

  // 中国银行卡 (T64): worded like a card, plans renew, packs one-time.
  it('Stripe zh: 中国银行卡 renews like a card, packs stay one-time', () => {
    const zh = createTranslator({ locale: 'zh', messages: zhMessages, namespace: 'paywall' }) as unknown as typeof t
    const sayZh = (msg: PaywallMessage) => zh(msg.key, msg.values)
    expect(sayZh(methodLabel('stripe', 'cn_card'))).toBe('中国银行卡')
    // No-break spaces keep "Apple Pay" / "Google Pay" whole when the row wraps at 375.
    expect(sayZh(methodLabel('stripe', 'card'))).toBe('海外银行卡 · Apple\u00a0Pay · Google\u00a0Pay')
    expect(sayZh(methodLabel('stripe', 'alipay'))).toBe('支付宝')
    expect(sayZh(methodNote('stripe', { kind: 'plan', method: 'cn_card', period: 'month' }))).toBe('自动续费，随时可取消')
    expect(sayZh(methodNote('stripe', { kind: 'pack', method: 'cn_card', period: 'month' }))).toBe('一次性付款')
    expect(sayZh(planFinePrint('stripe', { method: 'cn_card', period: 'month', price: '$19.90' }))).toBe('按月以 $19.90 自动续费 · 随时可取消 · 美元')
  })

  it('/pricing FAQ: both channels answer how to cancel; Waffo points at Cancel subscription', () => {
    const answer = (channel: PaymentChannel) => pricingFaq(channel).find((item) => item.question === 'How do I cancel my plan?')?.answer
    expect(answer('stripe')).toMatch(/Manage subscription/)
    expect(answer('waffo')).toMatch(/Cancel subscription/)
  })
})
