import 'server-only'

import sharp from 'sharp'

import type { WorkMark } from '../rules'
import { MARK_CORNER, MARK_SAMPLE_CENTRE, MARK_SAMPLE_LABEL } from './mark-assets.generated'
import { CENTRE_OPACITY, centrePlacement, CORNER_FONT_RATIO, CORNER_OPACITY, cornerPlacement, LABEL_FONT_RATIO, type Size } from './mark-geometry'

// The visible mark of a free work as one straight-alpha RGBA layer the size of the picture:
// the corner mark of a personal free work, or a promotion sample's centre mark under its label.
// Built from the bitmaps scripts/build-watermark.ts rendered, so no font is needed here (Vercel
// has none).
export type Overlay = Size & { rgba: Uint8Array }

type Bitmap = Size & { data: Buffer }

const CORNER_PNG = Buffer.from(MARK_CORNER.png, 'base64')
const LABEL_PNG = Buffer.from(MARK_SAMPLE_LABEL.png, 'base64')
const CENTRE_PNG = Buffer.from(MARK_SAMPLE_CENTRE.png, 'base64')
const sizes = new Map<Buffer, Promise<Size>>()

function sizeOf(png: Buffer): Promise<Size> {
  let size = sizes.get(png)
  if (!size) {
    size = sharp(png).metadata().then(({ width, height }) => ({ width: width ?? 1, height: height ?? 1 }))
    sizes.set(png, size)
  }
  return size
}

async function scaled(png: Buffer, place: Size): Promise<Bitmap> {
  const { data, info } = await sharp(png).resize(place.width, place.height, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

// Source-over of one straight-alpha RGBA bitmap onto the layer at `opacity`, clipped to it.
function blit(layer: Overlay, bitmap: Bitmap, left: number, top: number, opacity: number) {
  const x0 = Math.max(0, left)
  const x1 = Math.min(layer.width, left + bitmap.width)
  for (let y = Math.max(0, top); y < Math.min(layer.height, top + bitmap.height); y++) {
    for (let x = x0; x < x1; x++) {
      const s = ((y - top) * bitmap.width + (x - left)) * 4
      const a = (bitmap.data[s + 3]! / 255) * opacity
      if (a <= 0) continue
      const d = (y * layer.width + x) * 4
      const below = layer.rgba[d + 3]! / 255
      const out = a + below * (1 - a)
      for (let c = 0; c < 3; c++) layer.rgba[d + c] = Math.round((bitmap.data[s + c]! * a + layer.rgba[d + c]! * below * (1 - a)) / out)
      layer.rgba[d + 3] = Math.round(out * 255)
    }
  }
}

async function drawCorner(layer: Overlay, png: Buffer, font: number, ratio: number, opacity: number) {
  const place = cornerPlacement(layer, { ...(await sizeOf(png)), font }, ratio)
  blit(layer, await scaled(png, place), place.left, place.top, opacity)
}

async function buildOverlay(size: Size, mark: WorkMark): Promise<Overlay> {
  const layer: Overlay = { ...size, rgba: new Uint8Array(size.width * size.height * 4) }
  if (mark === 'corner') {
    await drawCorner(layer, CORNER_PNG, MARK_CORNER.font, CORNER_FONT_RATIO, CORNER_OPACITY)
    return layer
  }
  const centre = centrePlacement(size, await sizeOf(CENTRE_PNG))
  blit(layer, await scaled(CENTRE_PNG, centre), centre.left, centre.top, CENTRE_OPACITY)
  await drawCorner(layer, LABEL_PNG, MARK_SAMPLE_LABEL.font, LABEL_FONT_RATIO, 1)
  return layer
}

// A warm function serves the same few sizes again and again (gallery widths, thumbnails), so the
// last few layers are kept. Each is width × height × 4 bytes (≈ 4.7MB at 1080 × 1080; a 4K
// corner layer is ≈ 33MB, so only a few are kept).
const CACHE_SIZE = 4
const cache = new Map<string, Promise<Overlay>>()

export function overlayFor(size: Size, mark: WorkMark): Promise<Overlay> {
  const key = `${mark}:${size.width}x${size.height}`
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }
  const made = buildOverlay(size, mark)
  made.catch(() => cache.delete(key))
  cache.set(key, made)
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string)
  return made
}

// Source-over of the layer onto an RGBA picture of the same size, in place. A see-through pixel
// of a cut-out takes the mark's own alpha, so the 透明底 file carries the mark too.
export function applyOverlay(picture: Uint8Array, overlay: Overlay): void {
  const { rgba } = overlay
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3]! / 255
    if (a === 0) continue
    const below = picture[i + 3]! / 255
    const out = a + below * (1 - a)
    for (let c = 0; c < 3; c++) picture[i + c] = Math.round((rgba[i + c]! * a + picture[i + c]! * below * (1 - a)) / out)
    picture[i + 3] = Math.round(out * 255)
  }
}
