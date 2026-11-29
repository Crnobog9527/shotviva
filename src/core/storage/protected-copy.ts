import 'server-only'

import { protectedCopyKeyFor } from './keys'
import type { ObjectStore } from './object-store'
import type { WorkMark } from './rules'
import { stageVariant } from './stage-variant'
import { applyWatermark } from './watermark'

// THE protected copy of a marked work, for any server path that hands its full picture to a
// browser or a partner by link (the partner API, the share pages): the R2 key of its protected
// JPEG (storage/protect: the corner mark at full size, or the 1600 px sample). Made from the
// stored original on first use, then reused; kept under the owner's outputs/ prefix for as long
// as the work (no 7-day lifecycle, so a 7-day link outlives nothing), and deleted with it
// (jobs/kept-inputs.ts workFileKeys). Sign the key you get; never sign a marked work's outputKey.
// A clean work has no protected copy: use its outputKey.
export async function protectedWorkCopy(store: ObjectStore, work: { id: string; userId: string; outputKey: string; mark: WorkMark }): Promise<string> {
  const key = protectedCopyKeyFor(work.userId, work.id, work.mark)
  await stageVariant(store, { sourceKey: work.outputKey, key, contentType: 'image/jpeg', make: (source) => applyWatermark(source, work.mark) })
  return key
}
