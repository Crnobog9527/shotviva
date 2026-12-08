import { NextIntlClientProvider } from 'next-intl'
import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { guideWallet, needsExternalBrowser } from '@/core/billing/paywall/copy'
import { WechatBrowserGuide } from '@/core/billing/paywall/wechat-browser-guide'
import en from '@/site/messages/en.json'
import zh from '@/site/messages/zh.json'

// Inside WeChat's browser the wallet line starts no checkout: it shows the way to the phone's own.
describe('needsExternalBrowser', () => {
  it('only the wallet line inside WeChat; cards and other browsers check out as usual', () => {
    expect(needsExternalBrowser(true, 'alipay')).toBe(true)
    expect(needsExternalBrowser(true, 'card')).toBe(false)
    expect(needsExternalBrowser(true, 'cn_card')).toBe(false)
    expect(needsExternalBrowser(true, null)).toBe(false)
    expect(needsExternalBrowser(false, 'alipay')).toBe(false)
  })
})

describe('guideWallet', () => {
  it('names WeChat Pay only where the channel takes it for the price', () => {
    expect(guideWallet('waffo', true, 4990)).toBe('both')
    expect(guideWallet('waffo', true, null)).toBe('both')
    expect(guideWallet('stripe', true, 29_900)).toBe('both')
    expect(guideWallet('waffo', true, 29_900)).toBe('alipay')
    expect(guideWallet('waffo', false, 4990)).toBe('alipay')
    expect(guideWallet('stripe', false, 4990)).toBe('alipay')
  })
})

function render(locale: 'en' | 'zh', props: ComponentProps<typeof WechatBrowserGuide>) {
  const provider: ComponentProps<typeof NextIntlClientProvider> = { locale, messages: locale === 'zh' ? zh : en, timeZone: 'UTC', children: createElement(WechatBrowserGuide, props) }
  return renderToStaticMarkup(createElement(NextIntlClientProvider, provider)).replace(/&#x27;/g, "'")
}

describe('WechatBrowserGuide', () => {
  it('zh: the way through the ··· menu, naming the wallets that work in the browser', () => {
    const html = render('zh', { wallet: 'both', failedLink: null })
    expect(html).toContain('请在浏览器里付款')
    expect(html).toContain('微信里无法完成支付宝和微信支付付款')
    expect(html).toContain('点右上角「…」')
    expect(html).toContain('选择「在浏览器打开」')
    expect(render('zh', { wallet: 'alipay', failedLink: null })).toContain('微信里无法完成支付宝付款')
  })

  it('en: the same, and the link to long-press only when copying failed', () => {
    const html = render('en', { wallet: 'both', failedLink: null })
    expect(html).toContain('Tap “…” at the top right')
    expect(html).toContain('Choose “Open in Browser”')
    expect(html).not.toContain('Press and hold')
    const failed = render('en', { wallet: 'alipay', failedLink: 'https://shotviva.com/pricing?buy=pack_s' })
    expect(failed).toContain('https://shotviva.com/pricing?buy=pack_s')
    expect(failed).toContain('Press and hold')
  })
})
