import 'server-only'

import sharp from 'sharp'

import type { WorkMark } from '../rules'
import { MARK_CORNER, MARK_SAMPLE_CENTRE, MARK_SAMPLE_LABEL } from './mark-assets.generated'
import { CENTRE_OPACITY, centrePlacement, CORNER_FONT_RATIO, CORNER_OPACITY, cornerPlacement, LABEL_FONT_RATIO, type Size } from './mark-geometry'

// The visible mark of a free work as one straight-alpha RGBA layer covering only the part of the
// picture the mark touches (`left`, `top`, `width` × `height` inside a picture of `size`): the
// corner mark of a personal free work, or a promotion sample's centre mark and its label. A 4K
// picture's corner mark is a few hundred pixels, not a 33MB full-size layer. Built from the
// bitmaps scripts/build-watermark.ts rendered, so no font is needed here (Vercel has none).
export type Overlay = Size & { left: number; top: number; size: Size; rgba: Uint8Array }

type Bitmap = Size & { data: Buffer }
type Placed = { png: Buffer; place: Size & { left: number; top: number }; opacity: number }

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

// Source-over of one straight-alpha RGBA bitmap onto the layer at `opacity`, its top-left at
// (left, top) in picture pixels, clipped to the layer.
function blit(layer: Overlay, bitmap: Bitmap, left: number, top: number, opacity: number) {
  const x0 = Math.max(layer.left, left)
  const x1 = Math.min(layer.left + layer.width, left + bitmap.width)
  for (let y = Math.max(layer.top, top); y < Math.min(layer.top + layer.height, top + bitmap.height); y++) {
    for (let x = x0; x < x1; x++) {
      const s = ((y - top) * bitmap.width + (x - left)) * 4
      const a = (bitmap.data[s + 3]! / 255) * opacity
      if (a <= 0) continue
      const d = ((y - layer.top) * layer.width + (x - layer.left)) * 4
      const below = layer.rgba[d + 3]! / 255
      const out = a + below * (1 - a)
      for (let c = 0; c < 3; c++) layer.rgba[d + c] = Math.round((bitmap.data[s + c]! * a + layer.rgba[d + c]! * below * (1 - a)) / out)
      layer.rgba[d + 3] = Math.round(out * 255)
    }
  }
}

async function placed(size: Size, mark: WorkMark): Promise<Placed[]> {
  if (mark === 'corner') {
    return [{ png: CORNER_PNG, place: cornerPlacement(size, { ...(await sizeOf(CORNER_PNG)), font: MARK_CORNER.font }, CORNER_FONT_RATIO), opacity: CORNER_OPACITY }]
  }
  return [
    { png: CENTRE_PNG, place: centrePlacement(size, await sizeOf(CENTRE_PNG)), opacity: CENTRE_OPACITY },
    { png: LABEL_PNG, place: cornerPlacement(size, { ...(await sizeOf(LABEL_PNG)), font: MARK_SAMPLE_LABEL.font }, LABEL_FONT_RATIO), opacity: 1 },
  ]
}

async function buildOverlay(size: Size, mark: WorkMark): Promise<Overlay> {
  const parts = await placed(size, mark)
  const left = Math.max(0, Math.min(...parts.map((part) => part.place.left)))
  const top = Math.max(0, Math.min(...parts.map((part) => part.place.top)))
  const right = Math.min(size.width, Math.max(...parts.map((part) => part.place.left + part.place.width)))
  const bottom = Math.min(size.height, Math.max(...parts.map((part) => part.place.top + part.place.height)))
  const width = Math.max(0, right - left)
  const height = Math.max(0, bottom - top)
  const layer: Overlay = { left, top, width, height, size, rgba: new Uint8Array(width * height * 4) }
  for (const part of parts) blit(layer, await scaled(part.png, part.place), part.place.left, part.place.top, part.opacity)
  return layer
}

// A warm function serves the same few sizes again and again (gallery widths, thumbnails), so the
// last few layers are kept; each covers only the mark's own area.
const CACHE_SIZE = 8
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

// Source-over of the layer onto the RGBA picture it was built for, in place. A see-through pixel
// of a cut-out takes the mark's own alpha, so the 透明底 file carries the mark too.
export function applyOverlay(picture: Uint8Array, overlay: Overlay): void {
  const { rgba, size } = overlay
  for (let y = 0; y < overlay.height; y++) {
    for (let x = 0; x < overlay.width; x++) {
      const i = (y * overlay.width + x) * 4
      const a = rgba[i + 3]! / 255
      if (a === 0) continue
      const p = ((y + overlay.top) * size.width + (x + overlay.left)) * 4
      const below = picture[p + 3]! / 255
      const out = a + below * (1 - a)
      for (let c = 0; c < 3; c++) picture[p + c] = Math.round((rgba[i + c]! * a + picture[p + c]! * below * (1 - a)) / out)
      picture[p + 3] = Math.round(out * 255)
    }
  }
}
