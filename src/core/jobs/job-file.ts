import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { AppError } from '../errors'
import {
  applyWatermark,
  downloadVariantKeyFor,
  flattenOnWhite,
  signBatchZip,
  stageVariant,
  type Archive,
  type DownloadVariant,
  type ObjectStore,
} from '../storage'
import { workMarkFor, type WorkMark } from '../storage/rules'
import type { DownloadBackground } from '../storage/rules/download-background'
import { isCutOut } from './job-cut-out'
import { findOwnJob } from './job-lookup'
import type { Job } from './job-schema'

export type JobFile =
  // The clean output or a staged copy: the browser fetches it straight from R2, so no bytes pass
  // the function. A free work is only ever its marked copy (storage/protect: the corner mark at
  // full size, or a promotion sample), staged first: a 4K corner copy may pass Vercel's 4.5MB
  // response limit (AGENTS §6). No clean copy of a free work is ever signed.
  { kind: 'redirect'; url: string }

// Short: the URL is minted per request, so a revoked share never outlives it for long.
const SIGNED_GET_SECONDS = 300

type Deps = { db: SupabaseClient; store: ObjectStore }
// zip: writes (or reuses) the archive and signs it; tests pass a fake.
type PairDeps = Deps & { zip?(archive: Archive): Promise<string> }
type FileRequest = { userId: string; jobId: string; download: boolean; background?: DownloadBackground }

// The download route's logic: owner only (anyone else gets the same 404 as a missing job),
// finished jobs only, and the mark decided by the work itself (storage/rules workMarkFor): a free
// work stays marked after its owner pays, a paid work stays clean after the membership ends.
// background (白底 / 透明底, ARCHITECTURE §8): honoured unless the work is known to be opaque, so a
// cut-out the browser found itself still gets its choice; without one, nothing changes.
export async function resolveJobFile(deps: Deps, req: FileRequest): Promise<JobFile> {
  const job = await findOwnJob(deps.db, req.userId, req.jobId)
  if (!job || job.status !== 'succeeded' || !job.outputKey) throw new AppError('NOT_FOUND', 'Not found')
  const background = req.background && isCutOut(job) !== false ? req.background : null
  const mark = workMarkFor(job)
  const variant = stagedVariantFor(mark !== null, background)
  if (!variant) return signed(deps.store, job.outputKey, req.download ? `shotviva-${job.id}.png` : undefined)
  const key = await stage(deps.store, job, variant, mark)
  return signed(deps.store, key, req.download ? fileName(job.id, variant, background) : undefined)
}

// A free work's display and its 白底 download are the same marked JPEG on white; only a chosen
// 白底 is named -white.jpg.
function fileName(jobId: string, variant: ImageVariant, background: DownloadBackground | null): string {
  if (variant === 'marked-white' && background !== 'white') return `shotviva-${jobId}.jpg`
  return `shotviva-${jobId}${VARIANTS[variant].suffix}`
}

// The files that are not the stored original: a paid cut-out's 白底, and every copy of a free work.
function stagedVariantFor(free: boolean, background: DownloadBackground | null): ImageVariant | null {
  if (free) return background === 'transparent' ? 'marked' : 'marked-white'
  return background === 'white' ? 'white' : null
}

type ImageVariant = Exclude<DownloadVariant, 'both' | 'marked-both'>

const VARIANTS: Record<ImageVariant, { contentType: string; suffix: string; make(source: Uint8Array, mark: WorkMark | null): Promise<Uint8Array> }> = {
  // Paid cut-out → pure white JPEG, no mark (a paid work never carries one).
  white: { contentType: 'image/jpeg', suffix: '-white.jpg', make: (source) => flattenOnWhite(source) },
  // Free cut-out → its mark, alpha kept.
  marked: { contentType: 'image/png', suffix: '.png', make: (source, mark) => applyWatermark(source, markOrThrow(mark), 'transparent') },
  // Free work → its mark on white: the display copy, the 白底 download and the pair ZIP's JPEG.
  'marked-white': { contentType: 'image/jpeg', suffix: '-white.jpg', make: (source, mark) => applyWatermark(source, markOrThrow(mark)) },
}

function markOrThrow(mark: WorkMark | null): WorkMark {
  if (!mark) throw new Error('a marked copy of a clean work')
  return mark
}

async function stage(store: ObjectStore, job: Job, variant: ImageVariant, mark: WorkMark | null): Promise<string> {
  const spec = VARIANTS[variant]
  const key = downloadVariantKeyFor(job.userId, job.id, variant, mark)
  await stageVariant(store, { sourceKey: job.outputKey as string, key, contentType: spec.contentType, make: (source) => spec.make(source, mark) })
  return key
}

// 「下载白底 + 透明图」: one ZIP with both files, the same ones the two single downloads give
// (marked as the work is, as always), so a phone gets them from one tap. Written once to R2
// and handed out as a short signed link like the batch ZIP; a known opaque work has no pair.
export async function resolveJobPair(deps: PairDeps, req: { userId: string; jobId: string }): Promise<JobFile> {
  const job = await findOwnJob(deps.db, req.userId, req.jobId)
  if (!job || job.status !== 'succeeded' || !job.outputKey || isCutOut(job) === false) throw new AppError('NOT_FOUND', 'Not found')
  const mark = workMarkFor(job)
  const free = mark !== null
  const white = await stage(deps.store, job, free ? 'marked-white' : 'white', mark)
  const transparent = free ? await stage(deps.store, job, 'marked', mark) : job.outputKey
  const files = [
    { key: white, name: `shotviva-${job.id}-white.jpg` },
    { key: transparent, name: `shotviva-${job.id}.png` },
  ]
  const zip = { key: downloadVariantKeyFor(job.userId, job.id, free ? 'marked-both' : 'both', mark), name: `shotviva-${job.id}.zip`, files }
  return { kind: 'redirect', url: await (deps.zip ?? signBatchZip)(zip) }
}

async function signed(store: ObjectStore, key: string, downloadName: string | undefined): Promise<JobFile> {
  return { kind: 'redirect', url: await store.presignGet(key, { expiresInSeconds: SIGNED_GET_SECONDS, downloadName }) }
}
