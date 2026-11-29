// Upload rules shared by the browser (modules/image/workspace) and the server checks.
// Client-safe on purpose: no server-only imports here.

// 20MB is the file picker's limit, not what we store: the browser compresses first and the
// original never leaves the device (ARCHITECTURE §8.2). The server re-checks with HEAD
// because a presigned PUT cannot cap the body size.
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

// No HEIC: Vercel's sharp has no HEIF decoder, and iOS converts to JPEG when it is not offered.
export const UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number]

export const UPLOAD_ACCEPT = UPLOAD_CONTENT_TYPES.join(',')

export function isUploadContentType(value: string): value is UploadContentType {
  return (UPLOAD_CONTENT_TYPES as readonly string[]).includes(value)
}

// Inputs beyond a 2048 long edge add upload time and nothing to the output.
export const INPUT_LONG_EDGE = 2048
export const INPUT_JPEG_QUALITY = 0.85

export const UPLOAD_URL_TTL_SECONDS = 60
// A batch's tickets (POST /api/uploads/batch) wait in the browser while the photos ahead of them
// compress and upload, three at a time, so they live longer; still only for keys the server chose.
export const BATCH_UPLOAD_URL_TTL_SECONDS = 300
// How many tickets one batch request hands out.
export const BATCH_UPLOAD_TICKETS_MAX = 10

// Long edge of the preview kept with each result once the upload itself is deleted
// (ARCHITECTURE §8 「原图小图」); the photo page states it in its facts.
export const INPUT_PREVIEW_PX = 768

export { MATTE_DARK, MATTE_WHITE, matteCss, matteFor, type Matte } from './alpha-matte'

// How a work's copies are marked (Owner 2026-11-29, ARCHITECTURE §6.2「免费作品保护」), decided by
// the work alone, never by its owner's membership: a paid work is never marked; a free-pool work is
// marked 'corner' (a personal free work: "Made with Shotviva" in the corner, full size) or 'sample'
// (made with an org's promotion credits, org_id set at insert: a 1600 px sample with a centre mark
// and the 「样片 · 未授权商用」 label). Client-safe: the views read it to label a work.
export type WorkMark = 'corner' | 'sample'
// orgId: required wherever an org work can reach (public gallery works are never org works, 1941).
// unlockedAt: set once the owner unlocked the free work with paid credits (2044, 解锁原图): from
// then on it is served clean like a paid work. Required, so no path forgets to read it.
export type MarkedWork = { creditPool: 'free' | 'paid' | null | undefined; orgId?: string | null; unlockedAt: Date | string | null }

export function workMarkFor(work: MarkedWork): WorkMark | null {
  if (work.creditPool !== 'free' || work.unlockedAt) return null
  return work.orgId ? 'sample' : 'corner'
}

// Which kept copies (list, tile, gallery) a work is served from: its mark, or 'unlocked' for a free
// work unlocked with paid credits (2044). An unlocked work's copies are clean like a paid work's but
// under their own keys (tag u1): a free work made before 2026-11-22 still has its old corner-marked
// copies under the clean keys (-thumb.webp, -tile.webp, -gallery-v1-*), which must never be read as
// its clean copy once it is unlocked.
export type CopyKind = WorkMark | 'unlocked'
export function copyKindFor(work: MarkedWork): CopyKind | null {
  if (work.creditPool === 'free' && work.unlockedAt) return 'unlocked'
  return workMarkFor(work)
}
// What a copy of this kind is drawn with: an unlocked work's is clean.
export const drawnMark = (kind: CopyKind | null): WorkMark | null => (kind === 'unlocked' ? null : kind)

// How a work's files are served, for the pages: 'free' while marked (the corner mark or a sample),
// 'paid' once clean (a paid work, or a free one unlocked with paid credits, 2044).
export const servedPool = (mark: WorkMark | null | undefined): 'free' | 'paid' => (mark ? 'free' : 'paid')

// A sample's long edge never passes this (the corner copy is the work's own size).
export const SAMPLE_MAX_EDGE = 1600

// The long edge of the file a work's download gives: the tier's size, capped for a sample.
export function savedLongEdge(mark: WorkMark | null, px: number): number {
  return mark === 'sample' && px > SAMPLE_MAX_EDGE ? SAMPLE_MAX_EDGE : px
}
