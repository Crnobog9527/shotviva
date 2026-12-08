import { NextIntlClientProvider } from 'next-intl'
import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { guideSubject, needsExternalBrowser } from '@/core/billing/paywall/copy'
import { WechatBrowserGuide } from '@/core/billing/paywall/wechat-browser-guide'
import en from '@/site/messages/en.json'
import zh from '@/site/messages/zh.json'

// Inside WeChat's browser no method starts a checkout: it shows the way to the phone's own.
describe('needsExternalBrowser', () => {
  it('any picked method inside WeChat, cards included; other browsers check out as usual', () => {
    for (const method of ['alipay', 'card', 'cn_card'] as const) {
      expect(needsExternalBrowser(true, method)).toBe(true)
      expect(needsExternalBrowser(false, method)).toBe(false)
    }
    expect(needsExternalBrowser(true, null)).toBe(false)
  })
})

describe('guideSubject', () => {
  it('the card, or the wallets with WeChat Pay named only where the channel takes it', () => {
    expect(guideSubject('waffo', 'card', true, 4990)).toBe('card')
    expect(guideSubject('stripe', 'cn_card', true, 4990)).toBe('card')
    expect(guideSubject('waffo', 'alipay', true, 4990)).toBe('both')
    expect(guideSubject('waffo', 'alipay', true, null)).toBe('both')
    expect(guideSubject('stripe', 'alipay', true, 29_900)).toBe('both')
    expect(guideSubject('waffo', 'alipay', true, 29_900)).toBe('alipay')
    expect(guideSubject('waffo', 'alipay', false, 4990)).toBe('alipay')
    expect(guideSubject('stripe', 'alipay', false, 4990)).toBe('alipay')
  })
})

function render(locale: 'en' | 'zh', props: ComponentProps<typeof WechatBrowserGuide>) {
  const provider: ComponentProps<typeof NextIntlClientProvider> = { locale, messages: locale === 'zh' ? zh : en, timeZone: 'UTC', children: createElement(WechatBrowserGuide, props) }
  return renderToStaticMarkup(createElement(NextIntlClientProvider, provider)).replace(/&#x27;/g, "'")
}

describe('WechatBrowserGuide', () => {
  it('zh: the way through the ··· menu, naming the wallets that work in the browser', () => {
    const html = render('zh', { subject: 'both', failedLink: null })
    expect(html).toContain('请在浏览器里付款')
    expect(html).toContain('微信里无法完成支付宝和微信支付付款')
    expect(html).toContain('点右上角「…」')
    expect(html).toContain('选择「在浏览器打开」')
    expect(render('zh', { subject: 'alipay', failedLink: null })).toContain('微信里无法完成支付宝付款')
    const card = render('zh', { subject: 'card', failedLink: null })
    expect(card).toContain('银行卡付款请换到手机浏览器完成')
    expect(card).not.toContain('支付宝')
    expect(render('en', { subject: 'card', failedLink: null })).toContain("Please pay by card in your phone's browser.")
  })

  it('en: the same, and the link to long-press only when copying failed', () => {
    const html = render('en', { subject: 'both', failedLink: null })
    expect(html).toContain('Tap “…” at the top right')
    expect(html).toContain('Choose “Open in Browser”')
    expect(html).not.toContain('Press and hold')
    const failed = render('en', { subject: 'alipay', failedLink: 'https://shotviva.com/pricing?buy=pack_s' })
    expect(failed).toContain('https://shotviva.com/pricing?buy=pack_s')
    expect(failed).toContain('Press and hold')
  })
})
