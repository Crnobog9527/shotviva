import { describe, expect, it } from 'vitest'

import { IMAGE_COUNT_BASELINE_CREDITS, imageCount, tierCreditPrices, type PricedTemplate } from './photo-estimate'

const tpl = (standard: number, resolutions?: string[]): PricedTemplate => ({
  creditsCost: { '1k': standard, '2k': standard * 2, '4k': standard * 3 },
  ...(resolutions ? { imageOptions: { resolutions } } : {}),
})

describe('image count on the plans', () => {
  it('skips templates without Standard and unpriced ones', () => {
    expect(tierCreditPrices([tpl(20), tpl(15, ['2k']), tpl(0), tpl(Number.NaN)], '1k')).toEqual([20])
  })

  it('divides by one fixed baseline of 90 credits per image (Owner 2026-12-02)', () => {
    expect(IMAGE_COUNT_BASELINE_CREDITS).toBe(90)
    expect(imageCount(1990)).toBe(22)
    expect(imageCount(2000)).toBe(22)
    expect(imageCount(5500)).toBe(61)
    expect(imageCount(11500)).toBe(127)
    expect(imageCount(200)).toBe(2)
  })

  it('rounds down and says nothing when the credits do not cover one image', () => {
    expect(imageCount(179)).toBe(1)
    expect(imageCount(89)).toBeNull()
    expect(imageCount(0)).toBeNull()
    expect(imageCount(Number.NaN)).toBeNull()
  })
})
