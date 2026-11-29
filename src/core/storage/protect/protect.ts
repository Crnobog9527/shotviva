import 'server-only'

import sharp, { type Sharp } from 'sharp'

import { WHITE } from '../flatten'
import type { WorkMark } from '../rules'
import { freeCopySize, type SizeRule } from './mark-geometry'
import { applyOverlay, overlayFor } from './visible-mark'

// The one way a free work's pixels leave the server (Owner 2026-11-29, ARCHITECTURE §6.2): every
// served or saved copy of a free-pool work that is not unlocked carries its visible mark
// (mark-geometry.ts):
//   - 'corner', a personal free work: the full picture with "Made with Shotviva" in the corner;
//   - 'sample', an org promotion work: the long edge at most 1600 px, one faint centre mark and
//     the 「样片 · 未授权商用」 label;
// and is encoded as JPEG, WebP or, for a cut-out's 透明底 file, PNG with its alpha. No tracking
// mark is added any more (Owner 2026-11-29); tracking-decode.ts still reads copies made before.
// The stored original stays single and clean (ARCHITECTURE §6.2, §8): this only ever makes copies.

export type ProtectedFormat = 'jpeg' | 'webp' | 'png'

export type ProtectRequest = {
  mark: WorkMark
  size: SizeRule
  format: ProtectedFormat
  // 'white': a cut-out sits on white (JPEG has no alpha; lists show cut-outs on white).
  // 'keep': its transparency is kept (the 透明底 PNG, the gallery's WebP).
  background: 'white' | 'keep'
}

const ENCODE = {
  jpeg: (image: Sharp) => image.jpeg({ quality: 88, mozjpeg: true }),
  webp: (image: Sharp) => image.webp({ quality: 80 }),
  png: (image: Sharp) => image.png({ compressionLevel: 9 }),
} as const

export const CONTENT_TYPE: Record<ProtectedFormat, string> = { jpeg: 'image/jpeg', webp: 'image/webp', png: 'image/png' }

export async function protectImage(image: Uint8Array, req: ProtectRequest): Promise<Uint8Array> {
  const { width, height } = await sharp(image).metadata()
  if (!width || !height) throw new Error('protect: image has no dimensions')
  const size = freeCopySize({ width, height }, req.size, req.mark)
  let base = sharp(image).resize(size.width, size.height, { fit: 'fill' })
  if (req.background === 'white' || req.format === 'jpeg') base = base.flatten({ background: WHITE })
  const [raw, overlay] = await Promise.all([base.ensureAlpha().raw().toBuffer({ resolveWithObject: true }), overlayFor(size, req.mark)])
  applyOverlay(new Uint8Array(raw.data.buffer, raw.data.byteOffset, raw.data.length), overlay)
  let out = sharp(raw.data, { raw: { width: size.width, height: size.height, channels: 4 } })
  if (req.format === 'jpeg') out = out.removeAlpha()
  return new Uint8Array(await ENCODE[req.format](out).toBuffer())
}
