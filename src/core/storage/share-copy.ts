import 'server-only'

import sharp from 'sharp'

import { shareCopyKeyFor } from './keys'
import type { ObjectStore } from './object-store'
import type { WorkMark } from './rules'
import { stageVariant } from './stage-variant'

// What a share page shows of a work (ARCHITECTURE §6.2「作品集分享」): a 768 px WebP, about
// 30–50 KB against the 100 KB–5 MB file the link serves (a 2K PNG, a free work's full-size
// protected JPEG). 768 on the long edge fills the page's 4:5 frame on a 2× phone; a share link is
// opened mostly in WeChat on a slow cross-border line, where every 100 KB is about a second.
export const SHARE_COPY_PX = 768
const SHARE_COPY_QUALITY = 72

// Alpha kept (a cut-out stays one; the page sets it on white), EXIF dropped (sharp's default).
export async function shareDisplayImage(image: Uint8Array): Promise<Uint8Array> {
  const scaled = sharp(image).rotate().resize({ width: SHARE_COPY_PX, height: SHARE_COPY_PX, fit: 'inside', withoutEnlargement: true })
  return new Uint8Array(await scaled.webp({ quality: SHARE_COPY_QUALITY }).toBuffer())
}

// The display copy's key, made from `sourceKey` on first use and reused after (two racing first
// requests write the same bytes). `sourceKey` must be the file the link may serve for this work:
// the clean result only when `mark` is null, else the protected copy (core/work-share).
export async function shareCopy(store: ObjectStore, work: { userId: string; jobId: string; mark: WorkMark | null; sourceKey: string }): Promise<string> {
  const key = shareCopyKeyFor(work.userId, work.jobId, work.mark)
  await stageVariant(store, { sourceKey: work.sourceKey, key, contentType: 'image/webp', make: shareDisplayImage })
  return key
}
