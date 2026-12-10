import 'server-only'

import type { RpcClient } from '../billing/rpc'
import { AppError } from '../errors'
import { logger } from '../logger'
import { inputPreviewKeyFor, protectedWorkCopy, shareCopy, type ObjectStore } from '../storage'
import { workMarkFor } from '../storage/rules'
import type { SharedItem, WorkShare } from './share-schema'
import { SHARE_IMAGE_CACHE } from './share-image-host'
import { readWorkShare } from './share-store'

// The images of a shared collection (ARCHITECTURE §6.2「作品集分享」). The page only ever points at
// /api/s/w/<share>/<job>/{after,before}; those routes check the link here on every request and
// answer with a 302 to a 5-minute signed URL, as the owner's own file routes do, so no storage
// address is in the page and a revoked link stops serving within minutes. No image bytes pass
// the function (AGENTS §6).

const SIGNED_GET_SECONDS = 300

export type ShareImageSide = 'after' | 'before'
export const isShareImageSide = (value: string): value is ShareImageSide => value === 'after' || value === 'before'

type Deps = { db: RpcClient; store: ObjectStore }

// The result as anyone but its owner may see it. A free work is never served clean: it is the
// free-work protected copy (protectedWorkCopy: the corner mark at full size, or a promotion
// sample), made the first time it is asked for and kept and deleted with the work, then signed.
// A paid work is the clean file.
async function protectedResultKey(store: ObjectStore, ownerId: string, item: SharedItem): Promise<string> {
  const mark = workMarkFor(item)
  if (!mark) return item.outputKey
  return protectedWorkCopy(store, { id: item.jobId, userId: ownerId, outputKey: item.outputKey, mark })
}

// The photo the work was made from: the 768px, metadata-free preview (T32), never the upload
// itself. Only when the sharer opted in for this link; a work without one (made before T32, an
// edit, a preview that failed) has none to show.
const beforeKeyOf = (share: WorkShare, item: SharedItem) => inputPreviewKeyFor(share.ownerId, item.jobId)

// The key a link may serve for one of its images: someone else's job, a deleted work, a revoked
// link, a before the sharer did not opt into, and a missing before all answer the same 404. Read
// live on every call: nothing here is cached.
type ShareImageRequest = { shareId: string; jobId: string; side: ShareImageSide }
type Served = { key: string; share: WorkShare; item: SharedItem }

async function servedImage(deps: Deps, req: ShareImageRequest): Promise<Served> {
  const share = await readWorkShare(deps.db, req.shareId)
  const item = share?.items.find((entry) => entry.jobId === req.jobId)
  if (!share || !item) throw new AppError('NOT_FOUND', 'Not found')
  if (req.side === 'after') return { key: await protectedResultKey(deps.store, share.ownerId, item), share, item }
  if (!share.showBefore) throw new AppError('NOT_FOUND', 'Not found')
  const key = beforeKeyOf(share, item)
  if (!(await deps.store.head(key))) throw new AppError('NOT_FOUND', 'Not found')
  return { key, share, item }
}

// Where /api/s/w/<share>/<job>/<side> redirects: the full file, signed for 5 minutes. The link
// preview (og:image) and the pages when the image CDN is off use it.
export async function sharedImageUrl(deps: Deps, req: ShareImageRequest): Promise<string> {
  const { key } = await servedImage(deps, req)
  return deps.store.presignGet(key, { expiresInSeconds: SIGNED_GET_SECONDS })
}

// What the share page shows through the image CDN (/api/s/w/<share>/<job>/<side>/w768.webp,
// SHARE_IMAGE_CACHE in share-image-host.ts): the same check, then the 768 px display copy of the
// after (core/storage/share-copy.ts, cut from the very file sharedImageUrl would serve, so a free
// work stays marked) or the before preview, which is 768 px already. Signed for 5 minutes like
// the full file: the CDN fetches it at once, and a CDN that kept the redirect itself (it should
// follow it) still hands out a URL that outlives its 60-second copy. R2 answers it as
// SHARE_IMAGE_CACHE, so only the CDN's node copy counts towards the revocation bound.
export async function sharedDisplayUrl(deps: Deps, req: ShareImageRequest): Promise<string> {
  const { key, share, item } = await servedImage(deps, req)
  const shown = req.side === 'after' ? await shareCopy(deps.store, { userId: share.ownerId, jobId: item.jobId, mark: workMarkFor(item), sourceKey: key }) : key
  return deps.store.presignGet(shown, { expiresInSeconds: SIGNED_GET_SECONDS, cacheControl: SHARE_IMAGE_CACHE })
}

// Right after a link is made, the display copies of its first works, so the first visitor's
// largest image is not cut from a 2K original while they wait. Best effort: a failure is logged
// and the copy is made on first request instead.
export const SHARE_WARM_COPIES = 3

export async function warmDisplayCopies(deps: Deps, shareId: string): Promise<void> {
  try {
    const share = await readWorkShare(deps.db, shareId)
    for (const item of share?.items.slice(0, SHARE_WARM_COPIES) ?? []) await sharedDisplayUrl(deps, { shareId, jobId: item.jobId, side: 'after' })
  } catch (error) {
    logger.warn('work_share.display_copy_failed', { error })
  }
}

// Which works of an opted-in link still have their before photo, so the page shows a comparison
// only where there is one and the after alone elsewhere. One HEAD each, in parallel; an R2 error
// reads as missing (logged), never as a broken page.
export async function worksWithBefore(store: ObjectStore, share: WorkShare): Promise<Set<string>> {
  if (!share.showBefore) return new Set()
  const found = await Promise.all(
    share.items.map(async (item) => {
      try {
        return (await store.head(beforeKeyOf(share, item))) ? item.jobId : null
      } catch (error) {
        logger.warn('work_share.before_head_failed', { jobId: item.jobId, error })
        return null
      }
    }),
  )
  return new Set(found.filter((id): id is string => id !== null))
}

export const sharedImagePath = (shareId: string, jobId: string, side: ShareImageSide) => `/api/s/w/${shareId}/${jobId}/${side}`

// The display copy's file name in its route; the only one it answers.
export const SHARE_DISPLAY_FILE = 'w768.webp'
export const sharedDisplayPath = (host: string, shareId: string, jobId: string, side: ShareImageSide) => `${host}${sharedImagePath(shareId, jobId, side)}/${SHARE_DISPLAY_FILE}`
