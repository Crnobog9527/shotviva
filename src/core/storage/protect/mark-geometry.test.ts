import { describe, expect, it } from 'vitest'

import { MARK_CORNER, MARK_SAMPLE_LABEL } from './mark-assets.generated'
import { CENTRE_OPACITY, centrePlacement, CORNER_OPACITY, cornerPlacement, freeCopySize } from './mark-geometry'
import { overlayFor } from './visible-mark'

// The shapes the templates offer, plus an extreme banner: the marks must read the same on all.
const SHAPES = [
  { width: 1024, height: 1024 },
  { width: 912, height: 1136 },
  { width: 1360, height: 768 },
  { width: 768, height: 1360 },
  { width: 1728, height: 576 },
  { width: 480, height: 600 },
]

type Layer = { left: number; top: number; width: number; height: number; size: { width: number; height: number }; rgba: Uint8Array }
// The layer's alpha at a picture pixel (0 outside the area the layer covers).
const alphaAt = (overlay: Layer, x: number, y: number) =>
  x < overlay.left || y < overlay.top || x >= overlay.left + overlay.width || y >= overlay.top + overlay.height
    ? 0 : overlay.rgba[((y - overlay.top) * overlay.width + (x - overlay.left)) * 4 + 3]!

function inked(overlay: Layer) {
  const { width, height } = overlay.size
  let count = 0
  let max = 0
  let minX = width
  let minY = height
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = alphaAt(overlay, x, y)
      if (a === 0) continue
      count++
      max = Math.max(max, a)
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
    }
  }
  return { share: count / (width * height), max, minX, minY }
}

describe('mark geometry (Owner 2026-11-29)', () => {
  it('sets the corner marks inside the bottom-right corner at their share of the width', () => {
    for (const size of SHAPES) {
      const corner = cornerPlacement(size, { width: 593, height: 66, font: 64 }, 0.024)
      expect(corner.left + corner.width).toBeLessThanOrEqual(size.width)
      expect(corner.top + corner.height).toBeLessThanOrEqual(size.height)
      expect(corner.left).toBeGreaterThan(size.width * 0.5)
      const label = cornerPlacement(size, { width: 1022, height: 145, font: 64 }, 0.032)
      expect(label.height / size.width).toBeCloseTo((145 / 64) * 0.032, 2)
    }
  })

  it('centres the sample’s mark at 46% of the width, never taller than 40% of the height', () => {
    const square = centrePlacement({ width: 1000, height: 1000 }, { width: 1510, height: 329 })
    expect(square.width).toBe(460)
    expect(square.left).toBe(270)
    expect(square.top + square.height / 2).toBeCloseTo(500, 0)
    const banner = centrePlacement({ width: 1728, height: 576 }, { width: 1510, height: 329 })
    expect(banner.height).toBeLessThanOrEqual(576 * 0.4 + 1)
  })

  it('keeps a corner copy at full size and caps a sample at 1600 px, never enlarging', () => {
    expect(freeCopySize({ width: 2880, height: 2880 }, { kind: 'full' }, 'corner')).toEqual({ width: 2880, height: 2880 })
    expect(freeCopySize({ width: 2880, height: 2880 }, { kind: 'full' }, 'sample')).toEqual({ width: 1600, height: 1600 })
    expect(freeCopySize({ width: 3840, height: 2160 }, { kind: 'full' }, 'sample')).toEqual({ width: 1600, height: 900 })
    expect(freeCopySize({ width: 700, height: 500 }, { kind: 'full' }, 'sample')).toEqual({ width: 700, height: 500 })
    expect(freeCopySize({ width: 2048, height: 2560 }, { kind: 'width', width: 960 }, 'corner')).toEqual({ width: 960, height: 1200 })
    expect(freeCopySize({ width: 3000, height: 1000 }, { kind: 'short-edge', shortEdge: 480 }, 'sample')).toEqual({ width: 1440, height: 480 })
  })

  it('ships the bitmaps it was measured with', () => {
    expect(MARK_CORNER.font).toBe(64)
    expect(MARK_SAMPLE_LABEL.font).toBe(64)
  })
})

describe('the drawn marks at several shapes', () => {
  it('draws the corner mark in the bottom-right corner only, at 70% at most, a sliver of the picture', async () => {
    for (const size of SHAPES) {
      const ink = inked(await overlayFor(size, 'corner'))
      expect(ink.minX, `${size.width}×${size.height}`).toBeGreaterThan(size.width * 0.5)
      expect(ink.minY).toBeGreaterThan(size.height * 0.8)
      expect(ink.max).toBeLessThanOrEqual(Math.ceil(CORNER_OPACITY * 255) + 1)
      expect(ink.share).toBeLessThan(0.03)
    }
    // Only the mark's own area is held, not a layer the size of the picture.
    const big = await overlayFor({ width: 2880, height: 2880 }, 'corner')
    expect(big.rgba.length).toBeLessThan(2880 * 2880 * 4 * 0.05)
  })

  it('draws the sample’s centre mark faintly in the middle and its label in the corner', async () => {
    for (const size of SHAPES) {
      const overlay = await overlayFor(size, 'sample')
      const centre = centrePlacement(size, { width: 1510, height: 329 })
      let middle = 0
      for (let y = centre.top; y < centre.top + centre.height; y++) {
        for (let x = centre.left; x < centre.left + centre.width; x++) middle = Math.max(middle, alphaAt(overlay, x, y))
      }
      expect(middle, `${size.width}×${size.height}`).toBeGreaterThan(0)
      expect(middle).toBeLessThanOrEqual(Math.ceil(CENTRE_OPACITY * 255) + 1)
      // Nothing in the top-left quarter: one mark, not a tiled one.
      for (let y = 0; y < Math.min(centre.top, size.height / 4); y++) {
        for (let x = 0; x < size.width / 4; x++) expect(alphaAt(overlay, x, y)).toBe(0)
      }
    }
  })
})
