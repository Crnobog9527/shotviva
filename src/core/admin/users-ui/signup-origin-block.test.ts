import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { SignupTouch } from '../users/detail-types'
import { channelText, placeText, SignupOriginBlock } from './signup-origin-block'

const touch = (over: Partial<SignupTouch>): SignupTouch => ({
  key: 'direct', landingPath: '/', referrerHost: null, backlink: null,
  utm: { source: null, medium: null, campaign: null, term: null, content: null },
  affiliateSlug: null, shareTemplateId: null, graylum: false, landedAt: '2026-12-14T05:00:00Z', ...over,
})

describe('注册来源', () => {
  it('labels the channel as the growth page does, naming backlinks and unlisted sites', () => {
    expect(channelText(touch({ key: 'search:google', referrerHost: 'google.com' }))).toBe('搜索引擎 · Google')
    expect(channelText(touch({ key: 'direct' }))).toBe('直接访问')
    expect(channelText(touch({ key: 'other', referrerHost: 'toolify.ai', backlink: { name: 'Toolify', host: 'toolify.ai' } }))).toBe('其他网站 · 外链站「Toolify」')
    expect(channelText(touch({ key: 'other', referrerHost: 'example.org' }))).toBe('其他网站 · example.org')
  })

  it('names the country in Chinese', () => {
    expect(placeText({ country: 'CN', region: 'GD', city: '深圳' })).toBe('中国 · GD · 深圳')
  })

  it('shows the facts, and says so when nothing was recorded', () => {
    const html = renderToStaticMarkup(createElement(SignupOriginBlock, {
      origin: { geo: { country: 'US', region: 'CA', city: 'San Jose' }, touch: touch({ key: 'ai:chatgpt', referrerHost: 'chatgpt.com', landingPath: '/zh/pricing?utm_source=chatgpt.com', utm: { source: 'chatgpt.com', medium: null, campaign: null, term: null, content: null } }) },
      signupIp: '203.0.113.7',
    }))
    expect(html).toContain('AI 助手 · ChatGPT')
    expect(html).toContain('/zh/pricing?utm_source=chatgpt.com')
    expect(html).toContain('San Jose')
    expect(html).toContain('https://ipinfo.io/203.0.113.7')
    const none = renderToStaticMarkup(createElement(SignupOriginBlock, { origin: { geo: null, touch: null }, signupIp: null }))
    expect(none).toContain('2026-11-16 前注册')
    expect(none).not.toContain('ipinfo')
    expect(renderToStaticMarkup(createElement(SignupOriginBlock, { origin: 'failed', signupIp: null }))).toContain('没读出来')
  })
})
