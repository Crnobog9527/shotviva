import 'server-only'

import { galleryImage, type ObjectStore } from '../storage'
import { workMarkFor } from '../storage/rules'
import { logger } from '../logger'
import { CURRENT_COPY_VERSIONS, galleryCopyVersion, type GalleryCopyVersion } from './copy-version'
import { shownImage } from './reads'
import { GALLERY_WIDTHS, galleryVariantKey, galleryVariantVersion, storeGalleryVariants, type GalleryWidth, type VariantSource } from './variants'

export { GALLERY_WIDTHS, type GalleryWidth } from './variants'

// The image route's query must be exactly `w=480` or `w=960`. Anything else is a 404, so no
// one can make the CDN miss (and us read R2) by varying the query string.
// ?w= picks the size; ?v= names the copy the page expects (the clean one or the marked one), so
// a work unlocked with paid credits (2044) gets a new URL and the CDN never keeps serving its
// marked copy. The server still decides the copy from the database, and a v that is not the
// work's copy today is a 404 (renderGalleryImage), so no one can park a marked copy in the CDN
// under the u1 address before the unlock. Any other parameter or value is a 404 too (no way around
// the CDN by inventing queries). An address without v (pages before 2026-11-29) is served as is.
export function parseImageQuery(params: URLSearchParams): GalleryWidth | null {
  const keys = [...params.keys()]
  if (!keys.includes('w') || keys.some((key) => key !== 'w' && key !== 'v') || keys.length !== new Set(keys).size) return null
  const version = params.get('v')
  if (version !== null && !(CURRENT_COPY_VERSIONS as readonly string[]).includes(version)) return null
  return GALLERY_WIDTHS.find((width) => String(width) === params.get('w')) ?? null
}

// The copy the address names (?v=), once parseImageQuery has accepted the query; null without one.
export const imageVersionOf = (params: URLSearchParams): GalleryCopyVersion | null => (params.get('v') as GalleryCopyVersion | null) ?? null

const isMissing = (error: unknown) => error instanceof Error && error.name === 'NoSuchKey'

// The ready-made copy, or null when it is not there (an older work, a failed write). Any other
// read error is logged and also falls back: rendering is slower but still right.
async function readVariant(store: Pick<ObjectStore, 'get'>, key: string, jobId: string): Promise<Uint8Array | null> {
  try {
    return await store.get(key)
  } catch (error) {
    if (!isMissing(error)) logger.warn('gallery.variant_read_failed', { jobId, error })
    return null
  }
}

export type ImageDeps = {
  store: Pick<ObjectStore, 'get' | 'put'>
  // Runs a task after the response (the route passes next/server's after).
  defer: (task: () => Promise<unknown>) => void
}

// A work whose picture a public page may show. The caller has already decided that it may.
export type ServedWork = VariantSource

// THE way a public page gets a work's picture (the gallery, the share pages): `width` wide,
// WebP; a free work's copy carries the corner mark (storage/protect; a public work is never an org
// work, 1941), a paid work's is a clean resize. Normally the copy stored for that pool's
// version (variants.ts), read as is. Without one, today's render from the original, and both
// sizes are written after the response for the next miss, once `stillShown` (if given) confirms
// the work is still shown, so a copy does not outlive its approval. The original never leaves the
// private bucket as is. null when the original is already gone (a work being deleted).
export async function servedWorkImage(
  deps: ImageDeps,
  work: ServedWork,
  width: GalleryWidth,
  stillShown: () => Promise<boolean> = async () => true,
): Promise<Uint8Array | null> {
  const stored = await readVariant(deps.store, galleryVariantKey(work.outputKey, width, galleryVariantVersion(work)), work.id)
  if (stored) return stored
  const original = await deps.store.get(work.outputKey).catch((error: unknown) => {
    // A file already gone (the work is being deleted) is a 404, not a server error.
    if (isMissing(error)) return null
    throw error
  })
  if (!original) return null
  const body = await galleryImage(original, width, workMarkFor(work))
  deps.defer(async () => {
    if (await stillShown()) await storeGalleryVariants(deps.store, work, original, { [width]: body })
  })
  return body
}

// The image route's body, once the route knows the gallery is open: null for any work the gallery
// does not show (the route answers 404), WRONG_VERSION when the address names a copy the work is
// not served from today (the route answers a 404 the CDN keeps only briefly).
export const WRONG_VERSION = 'wrong-version' as const
export async function renderGalleryImage(deps: ImageDeps, id: string, width: GalleryWidth, version: GalleryCopyVersion | null = null): Promise<Uint8Array | null | typeof WRONG_VERSION> {
  const shown = await shownImage(id)
  if (!shown) return null
  if (version !== null && version !== galleryCopyVersion(shown)) return WRONG_VERSION
  return servedWorkImage(deps, { id, ...shown }, width, async () => (await shownImage(id)) !== null)
}

// Where a page points an <img>; ?w= picks the size.
// version: the copy the work is served from (copy-version.ts: clean, marked, or unlocked); its URL
// changes when that changes.
export function galleryImagePath(id: string, width: GalleryWidth, version: GalleryCopyVersion): string {
  return `/api/gallery/${id}/image?w=${width}&v=${version}`
}
