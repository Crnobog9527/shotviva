import { describe, expect, it } from 'vitest'

import { clampCentre, clampZoom, cropRect, isWholePhoto, maxZoomFor, panCentre, photoPlacement } from './crop-math'

describe('crop math', () => {
  it('zoom 1 is the whole photo', () => {
    expect(cropRect(2250, 3000, 1, { x: 0.2, y: 0.9 })).toEqual({ left: 0, top: 0, width: 2250, height: 3000 })
    expect(isWholePhoto(1)).toBe(true)
  })

  it('keeps the photo ratio and stays inside the photo', () => {
    const rect = cropRect(2250, 3000, 2, { x: 0.95, y: 0.05 })
    expect(rect).toEqual({ left: 1125, top: 0, width: 1125, height: 1500 })
    expect(rect.width / rect.height).toBeCloseTo(2250 / 3000)
  })

  it('centres the frame where asked', () => {
    expect(cropRect(1000, 1000, 4, { x: 0.5, y: 0.5 })).toEqual({ left: 375, top: 375, width: 250, height: 250 })
  })

  it('clamps zoom and centre', () => {
    expect(clampCentre({ x: 0, y: 1 }, 2)).toEqual({ x: 0.25, y: 0.75 })
    expect(cropRect(100, 100, 99, { x: 0.5, y: 0.5 }).width).toBe(25)
    expect(cropRect(100, 100, 0, { x: 0.5, y: 0.5 }).width).toBe(100)
  })

  it('drags move the photo with the finger', () => {
    // Dragging left by half the frame at zoom 2 moves the view a quarter of the photo right.
    expect(panCentre({ x: 0.5, y: 0.5 }, 2, -100, 0, 200, 300)).toEqual({ x: 0.75, y: 0.5 })
  })

  it('places the photo so the centre sits mid-frame', () => {
    expect(photoPlacement(1, { x: 0.5, y: 0.5 })).toEqual({ size: 100, left: 0, top: 0 })
    expect(photoPlacement(2, { x: 0.75, y: 0.25 })).toEqual({ size: 200, left: -100, top: 0 })
  })

  it('keeps the cut-out at least 512 px on its short side', () => {
    expect(maxZoomFor(1080, 1440)).toBeCloseTo(1080 / 512)
    expect(maxZoomFor(4000, 3000)).toBe(4)
    expect(maxZoomFor(400, 300)).toBe(1)
    const max = maxZoomFor(1080, 1440)
    expect(cropRect(1080, 1440, clampZoom(4, max), { x: 0.5, y: 0.5 }).width).toBeGreaterThanOrEqual(512)
  })
})
