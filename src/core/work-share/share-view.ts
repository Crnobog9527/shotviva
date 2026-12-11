import 'server-only'

import { workMarkFor, type WorkMark } from '../storage/rules'
import type { RpcClient } from '../billing/rpc'
import type { ObjectStore } from '../storage'
import { sharedDisplayPath, sharedImagePath, worksWithBefore, type ShareImageSide } from './share-images'
import type { WorkShare } from './share-schema'
import { readWorkShare } from './share-store'

// What the public collection page renders. Only route paths and display fields: no storage key,
// no owner id, nothing the sharer typed into a work (the note, the copy fields).
export type SharedWorkView = {
  jobId: string
  templateName: string
  // The full file's route: the link preview (og:image) uses it.
  afterUrl: string
  // Present only when the sharer opted in and the work still has its before photo.
  beforeUrl: string | null
  // What the page shows: the same routes, or the 768 px display copies on the image CDN when that
  // is on (share-image-host.ts).
  afterSrc: string
  beforeSrc: string | null
  // A free work's mark (corner, or a promotion sample), labelled as such on the page; null when clean.
  mark: WorkMark | null
  aspectRatio: string | null
}

export type WorkShareView = {
  id: string
  title: string | null
  note: string | null
  createdAt: Date
  ref: string | null
  showBefore: boolean
  works: SharedWorkView[]
}

type Deps = { db: RpcClient; store: () => ObjectStore; templateName(templateId: string): string; imageHost?: string | null }

export function shareViewOf(share: WorkShare, withBefore: ReadonlySet<string>, templateName: (id: string) => string, imageHost: string | null = null): WorkShareView {
  const shown = (jobId: string, side: ShareImageSide) => (imageHost ? sharedDisplayPath(imageHost, share.id, jobId, side) : sharedImagePath(share.id, jobId, side))
  return {
    id: share.id,
    title: share.title,
    note: share.note,
    createdAt: share.createdAt,
    ref: share.ref,
    showBefore: share.showBefore,
    works: share.items.map((item) => ({
      jobId: item.jobId,
      templateName: templateName(item.templateId),
      afterUrl: sharedImagePath(share.id, item.jobId, 'after'),
      beforeUrl: withBefore.has(item.jobId) ? sharedImagePath(share.id, item.jobId, 'before') : null,
      afterSrc: shown(item.jobId, 'after'),
      beforeSrc: withBefore.has(item.jobId) ? shown(item.jobId, 'before') : null,
      mark: workMarkFor(item),
      aspectRatio: item.aspectRatio,
    })),
  }
}

// null for a link that does not open (malformed, missing, revoked, banned owner).
export async function loadWorkShareView(deps: Deps, shareId: string): Promise<WorkShareView | null> {
  const share = await readWorkShare(deps.db, shareId)
  if (!share) return null
  const withBefore = share.showBefore ? await worksWithBefore(deps.store(), share) : new Set<string>()
  return shareViewOf(share, withBefore, deps.templateName, deps.imageHost ?? null)
}
