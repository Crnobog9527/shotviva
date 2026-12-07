import { describe, expect, it } from 'vitest'

import { isWechatBrowser, wechatMetadata } from './wechat-browser'

describe('isWechatBrowser', () => {
  it('spots WeChat’s in-app browser by MicroMessenger', () => {
    const wechat = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50(0x18003237) NetType/WIFI Language/zh_CN'
    expect(isWechatBrowser(wechat)).toBe(true)
    expect(isWechatBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36 micromessenger/8.0.47')).toBe(true)
  })

  it('is false for other browsers and for a missing User-Agent', () => {
    expect(isWechatBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1')).toBe(false)
    expect(isWechatBrowser('')).toBe(false)
    expect(isWechatBrowser(null)).toBe(false)
    expect(isWechatBrowser(undefined)).toBe(false)
  })
})

describe('wechatMetadata', () => {
  it('adds the metadata key only when true', () => {
    expect(wechatMetadata(true)).toEqual({ in_wechat: 'true' })
    expect(wechatMetadata(false)).toEqual({})
    expect(wechatMetadata(undefined)).toEqual({})
  })
})
