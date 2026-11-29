import 'server-only'

import sharp from 'sharp'

import { WHITE } from './flatten'
import { protectImage } from './protect/protect'
import type { DownloadBackground } from './rules/download-background'
import type { WorkMark } from './rules'

// Decided per work, never by the owner's membership (ARCHITECTURE §6.2, rules workMarkFor): a
// free-pool work's copies carry its mark ('corner' for a personal free work, 'sample' for an org
// promotion work), a paid work's never do, whatever their visibility or the owner's paid_until.
// The single stored output stays clean either way; every function here only makes copies.

// A free work's download or display copy (protect/protect.ts). White (the default, and what every
// display of a free work uses): JPEG on white. Transparent (a cut-out's 透明底 download): PNG with
// its alpha kept, the same mark on top. Both are staged on R2 by the caller (a corner copy is the
// work's full size, so it may pass Vercel's 4.5MB response limit; AGENTS §6).
export async function applyWatermark(image: Uint8Array, mark: WorkMark, background: DownloadBackground = 'white'): Promise<Uint8Array> {
  if (background === 'transparent') return protectImage(image, { mark, size: { kind: 'full' }, format: 'png', background: 'keep' })
  return protectImage(image, { mark, size: { kind: 'full' }, format: 'jpeg', background: 'white' })
}

// The public gallery's copy of a work (ARCHITECTURE §9 第 3、9 条): `width` wide (never up), WebP.
// A marked work's copy is protected; a clean work's is a plain resize. A cut-out keeps its
// transparency.
export async function galleryImage(image: Uint8Array, width: number, mark: WorkMark | null): Promise<Uint8Array> {
  if (mark) return protectImage(image, { mark, size: { kind: 'width', width }, format: 'webp', background: 'keep' })
  return new Uint8Array(await sharp(image).resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer())
}

// The tile copy cut from a list copy that already exists: the same picture, smaller. No mark is
// added: a marked work's list copy carries its mark already.
export async function workTileFromThumb(thumb: Uint8Array, shortEdge: number): Promise<Uint8Array> {
  const scaled = sharp(thumb).resize({ width: shortEdge, height: shortEdge, fit: 'outside', withoutEnlargement: true })
  return new Uint8Array(await scaled.webp({ quality: 78 }).toBuffer())
}

// The small copy of a work its owner sees in lists (ARCHITECTURE §8.3「作品小图」): the short edge
// scaled to `shortEdge` (never up), so it still fills a 4:5 tile whatever the work's shape; a
// cut-out sits on white, as everywhere the app shows one small; marked like the full file. WebP.
export async function workThumbImage(image: Uint8Array, shortEdge: number, mark: WorkMark | null): Promise<Uint8Array> {
  if (mark) return protectImage(image, { mark, size: { kind: 'short-edge', shortEdge }, format: 'webp', background: 'white' })
  const scaled = sharp(image).resize({ width: shortEdge, height: shortEdge, fit: 'outside', withoutEnlargement: true }).flatten({ background: WHITE })
  return new Uint8Array(await scaled.webp({ quality: 78 }).toBuffer())
}
