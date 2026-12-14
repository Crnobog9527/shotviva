import { describe, expect, it } from 'vitest'

import { matchBacklink, sourceKeyOf, type TouchFacts } from './signup-source'

const touch = (over: Partial<TouchFacts>): TouchFacts => ({ landingPath: '/', referrerHost: null, utmSource: null, utmMedium: null, promoter: false, ...over })

describe('sourceKeyOf', () => {
  it('names search engines, AI assistants and social sites by referrer', () => {
    expect(sourceKeyOf(touch({ referrerHost: 'google.com' }))).toBe('search:google')
    expect(sourceKeyOf(touch({ referrerHost: 'google.co.uk' }))).toBe('search:google')
    expect(sourceKeyOf(touch({ referrerHost: 'gemini.google.com' }))).toBe('ai:gemini')
    expect(sourceKeyOf(touch({ referrerHost: 'chatgpt.com' }))).toBe('ai:chatgpt')
    expect(sourceKeyOf(touch({ referrerHost: 'bing.com' }))).toBe('search:bing')
    expect(sourceKeyOf(touch({ referrerHost: 'weixin110.qq.com' }))).toBe('social:wechat')
  })

  it('reads campaign tags, ad clicks and promoter links before the referrer', () => {
    expect(sourceKeyOf(touch({ utmSource: 'producthunt', referrerHost: 'google.com' }))).toBe('social:producthunt')
    expect(sourceKeyOf(touch({ utmSource: 'newsletter-x' }))).toBe('other')
    expect(sourceKeyOf(touch({ landingPath: '/?gclid=abc', referrerHost: 'google.com' }))).toBe('ads:google')
    expect(sourceKeyOf(touch({ utmSource: 'facebook', utmMedium: 'cpc' }))).toBe('ads:meta')
    expect(sourceKeyOf(touch({ promoter: true, landingPath: '/?ref=anna', referrerHost: 'google.com' }))).toBe('affiliate')
    // A ?ref= that is not a promoter's slug is a tag, as on the growth page.
    expect(sourceKeyOf(touch({ landingPath: '/?ref=producthunt' }))).toBe('social:producthunt')
    expect(sourceKeyOf(touch({ landingPath: '/?ref=toolify' }))).toBe('other')
    expect(sourceKeyOf(touch({ landingPath: '/?ref=chatgpt.com' }))).toBe('ai:chatgpt')
  })

  it('tells direct visits from unlisted sites', () => {
    expect(sourceKeyOf(touch({}))).toBe('direct')
    expect(sourceKeyOf(touch({ referrerHost: 'accounts.google.com' }))).toBe('direct')
    expect(sourceKeyOf(touch({ referrerHost: 'toolify.ai' }))).toBe('other')
  })
})

describe('matchBacklink', () => {
  const links = [{ name: 'Toolify', host: 'toolify.ai' }]
  it('matches the directory host and its subdomains only', () => {
    expect(matchBacklink('toolify.ai', links)?.name).toBe('Toolify')
    expect(matchBacklink('cn.toolify.ai', links)?.name).toBe('Toolify')
    expect(matchBacklink('nottoolify.ai', links)).toBeNull()
    expect(matchBacklink(null, links)).toBeNull()
  })
})
