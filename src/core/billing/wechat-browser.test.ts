import { describe, expect, it } from 'vitest'

import { inWechatBrowser, wechatMetadata } from './wechat-browser'

describe('WeChat in-app browser flag', () => {
  it('recognises WeChat’s browser by its user agent only', () => {
    expect(inWechatBrowser('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 MicroMessenger/8.0.49.2600 WeChat/arm64')).toBe(true)
    expect(inWechatBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit/605.1.15 Mobile Safari/604.1')).toBe(false)
    expect(inWechatBrowser(null)).toBe(false)
  })

  it('adds the metadata key only when true', () => {
    expect(wechatMetadata(true)).toEqual({ in_wechat: 'true' })
    expect(wechatMetadata(false)).toEqual({})
    expect(wechatMetadata(undefined)).toEqual({})
  })
})
