import { copyKindFor, type MarkedWork } from '../storage/rules'

// The version of what galleryImage draws (size rule, protection, WebP quality), per kind of copy.
// Bump it whenever that changes: copies made before then are simply not found, so each work is
// rendered once more with the new settings and stored under the new key, instead of serving stale
// bytes. Free works moved to the protected copy (storage/protect) on 2026-11-22: 'p1'; to the
// corner mark at full size on 2026-11-29: 'p2c' (a public work is never an org work, so never a
// sample). Older copies are never read again, only deleted with the work. A free work unlocked with
// paid credits (2044) is clean but under its own version 'u1': an old free work's v1 copies were
// drawn with the corner mark of the time and must never be served as its clean copy.
// Client-safe: the pages put the version in the image URL (image.ts galleryImagePath).
const VERSION = { paid: 'v1', free: 'p2c', unlocked: 'u1' } as const
export type GalleryCopyVersion = (typeof VERSION)[keyof typeof VERSION]
// The versions a work can be served from today, and every one ever written (for deleting a work).
export const CURRENT_COPY_VERSIONS: readonly GalleryCopyVersion[] = Object.values(VERSION)
export const ALL_COPY_VERSIONS = ['v1', 'p1', 'p2c', 'u1'] as const

export function galleryCopyVersion(work: Pick<MarkedWork, 'creditPool' | 'unlockedAt'>): GalleryCopyVersion {
  const kind = copyKindFor(work)
  return VERSION[kind === 'unlocked' ? 'unlocked' : kind ? 'free' : 'paid']
}
