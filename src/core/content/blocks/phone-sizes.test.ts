import { describe, expect, it } from 'vitest'

import { slotMaxPx } from '../../ui/srcset-cap'
import { coverSizes, phoneSizes, phoneSlot } from './phone-sizes'

// next/image's srcset widths around a phone card (next.config.ts defaults).
const WIDTHS = [256, 384, 640, 750, 828, 1080]
const picked = (viewport: number, slot: string, dpr: number) => WIDTHS.find((w) => w >= (viewport * parseInt(slot, 10) * dpr) / 100)

describe('phoneSlot', () => {
  it('makes a 3× phone fetch the 384 w file for a half-row card, up to a 430 px phone', () => {
    expect(phoneSlot(50)).toBe('29vw')
    for (const viewport of [360, 375, 390, 393, 412, 428, 430]) expect(picked(viewport, phoneSlot(50), 3)).toBe(384)
  })

  it('scales other slots the same way', () => {
    expect(phoneSlot(100)).toBe('58vw')
    expect(phoneSlot(46)).toBe('27vw')
  })
})

describe('phoneSizes', () => {
  it('keeps 58% for a 3× phone only and the real width for the rest', () => {
    expect(phoneSizes(50)).toBe('(min-resolution: 2.5dppx) 29vw, 50vw')
    expect(slotMaxPx(`(min-width: 1024px) 276px, (min-width: 768px) 25vw, ${phoneSizes(50)}`)).toBe(384)
  })
})

describe('coverSizes', () => {
  const hero = '(min-width: 1024px) 268px, (min-width: 768px) 320px, 50vw'

  it('widens the slot of a picture wider than its 4:5 plate by how much the crop drops', () => {
    // 16:9 in 4:5: drawn 2.22 times the plate's width.
    expect(coverSizes(hero, { width: 1280, height: 720 })).toBe('(min-width: 1024px) 596px, (min-width: 768px) 711px, 111vw')
    expect(coverSizes(`(min-width: 768px) 25vw, ${phoneSizes(50)}`, { width: 1280, height: 720 })).toBe('(min-width: 768px) 56vw, (min-resolution: 2.5dppx) 64vw, 111vw')
  })

  it('leaves a picture as tall as the plate or taller alone', () => {
    expect(coverSizes(hero, { width: 1080, height: 1350 })).toBe(hero)
    expect(coverSizes(hero, { width: 900, height: 1600 })).toBe(hero)
    expect(coverSizes(hero, { width: 0, height: 0 })).toBe(hero)
  })

  it('scales against another box', () => {
    expect(coverSizes('(min-width: 1024px) 236px, 100vw', { width: 1600, height: 900 }, 1)).toBe('(min-width: 1024px) 420px, 178vw')
  })
})
