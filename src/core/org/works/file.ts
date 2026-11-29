import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { AppError } from '../../errors'
import { logger } from '../../logger'
import { protectedWorkCopy, workThumbKeyFor, workTileKeyFor, writeWorkTile, type ObjectStore } from '../../storage'
import { copyKindFor, drawnMark, type CopyKind, type WorkMark } from '../../storage/rules'
import { archiveThumbKey } from './archive'
import { findOrgWork, type OrgWorkFile } from './reads'

// Same short life as the member's own file routes (core/jobs/job-file.ts).
const SIGNED_GET_SECONDS = 300

// tile: the smaller copy Photos' grid shows (§8.3 格子图), for the company view.
export type OrgWorkSize = 'thumb' | 'tile' | 'full'
type Request = { user: string; jobId: string; size: OrgWorkSize; download: boolean }

// The 企业作品 file route's logic: where to redirect an active member of the org (the owner or
// staff) for one of its works. Anything that is not a finished work of the org they are an active
// member of is the same 404 as a missing one.
// A list asks for the small copy and falls back to the full file when there is none. The full
// file is the clean original for a paid work; a free-pool work (made with the org's promotion
// credits) is a sample (ARCHITECTURE §6.2): its full file is the protected sample copy, and an
// archived one only ever has its protected small copy. No clean free work is signed.
export async function resolveOrgWorkFile(deps: { db: SupabaseClient; store: ObjectStore }, req: Request): Promise<string> {
  const found = await findOrgWork(deps.db, req.user, req.jobId)
  if (!found) throw new AppError('NOT_FOUND', 'Not found')
  // The mark first: an unlocked work's archive copy counts like a paid one's (no small copy needed).
  const kind = await markOf(deps.db, found)
  const mark = drawnMark(kind)
  const work = await servedCopy(deps.store, found, mark !== null)
  if (mark && req.size === 'full' && work.userId) return signedSample(deps.store, { ...work, userId: work.userId }, mark, req.download)
  const key = await smallOrFull(deps.store, work, req.size, kind)
  const downloadName = key === work.outputKey && req.download ? `shotviva-${work.id}.png` : undefined
  return deps.store.presignGet(key, { expiresInSeconds: SIGNED_GET_SECONDS, downloadName })
}

// The small copy a list asks for (the tile, else the list copy), or the clean original of a paid
// work asked for in full or without a small copy. A work of a deleted account (no maker), or one
// already copied for it, has its small copy in the archive (1971).
async function smallOrFull(store: ObjectStore, work: OrgWorkFile, size: OrgWorkSize, kind: CopyKind | null): Promise<string> {
  const thumb = work.userId ? workThumbKeyFor(work.userId, work.id, kind) : archiveThumbKey(work.outputKey)
  const tile = size === 'tile' ? await tileOf(store, work, thumb, kind) : null
  if (tile) return tile
  if (drawnMark(kind) || (size !== 'full' && (await exists(store, thumb)))) return thumb
  return work.outputKey
}

// A live promotion work's full picture: its protected sample (storage/protected-copy.ts).
async function signedSample(store: ObjectStore, work: OrgWorkFile & { userId: string }, mark: WorkMark, download: boolean): Promise<string> {
  const sample = await protectedWorkCopy(store, { id: work.id, userId: work.userId, outputKey: work.outputKey, mark })
  return store.presignGet(sample, { expiresInSeconds: SIGNED_GET_SECONDS, downloadName: download ? `shotviva-${work.id}.jpg` : undefined })
}

// The tile copy of a live work (its maker's account exists): the one that is there, or one cut
// now from the small copy (as the maker's own thumbnail route does; a free work's small copy is
// the protected one, so its tile is too). null for an archived work, or when there is no small
// copy to cut from: the caller then answers the small copy or the full file as for 'thumb'.
async function tileOf(store: ObjectStore, work: OrgWorkFile, thumb: string, kind: CopyKind | null): Promise<string | null> {
  if (!work.userId) return null
  const key = workTileKeyFor(work.userId, work.id, kind)
  if (await exists(store, key)) return key
  if (!(await exists(store, thumb))) return null
  return (await writeWorkTile(store, { userId: work.userId, jobId: work.id, mark: kind })) ? key : null
}

// Photos' company view, first screen: the signed tile address of each of these works that the
// user may read (the same member check as the route, one by one) and whose tile already exists,
// so the browser fetches it straight from storage. Nothing is made here; anything missing,
// archived, not theirs to read or failing is left out and the page falls back to the route.
export async function signedOrgTiles(deps: { db: SupabaseClient; store: () => ObjectStore }, user: string, jobIds: readonly string[]): Promise<Map<string, string>> {
  try {
    const store = deps.store()
    const signed = await Promise.all(
      jobIds.map(async (jobId) => {
        const work = await findOrgWork(deps.db, user, jobId)
        if (!work?.userId || work.archiveKey) return null
        const key = workTileKeyFor(work.userId, work.id, await markOf(deps.db, work))
        return (await exists(store, key)) ? ([jobId, await store.presignGet(key, { expiresInSeconds: SIGNED_GET_SECONDS })] as const) : null
      }),
    )
    return new Map(signed.filter((entry) => entry !== null))
  } catch (error) {
    logger.warn('org tiles not signed', { error })
    return new Map()
  }
}

// An unfinished account deletion's copy, once it is complete; else the work as it is. A marked
// work is only ever served by its small copy, so for one the archive counts only with that copy.
async function servedCopy(store: ObjectStore, found: OrgWorkFile, marked: boolean): Promise<OrgWorkFile> {
  const key = found.archiveKey
  if (!key || !(await exists(store, key))) return found
  if (marked && !(await exists(store, archiveThumbKey(key)))) return found
  return { ...found, userId: null, outputKey: key }
}

// Every work here was paid with the org's credits, so a free-pool one is a promotion sample,
// unless it was unlocked with the org's paid credits (2044). The file read (org_member_work_file)
// does not carry unlocked_at, so it is read here: from the job of a live work, from the archive
// row of an archived one (2045), so a work the org paid for stays clean after its maker is gone.
// Returns the copy kind (storage/rules copyKindFor): 'unlocked' keeps its clean copies apart.
async function markOf(db: SupabaseClient, work: Pick<OrgWorkFile, 'id' | 'userId' | 'creditPool'>): Promise<CopyKind | null> {
  if (work.creditPool !== 'free') return null
  const { data, error } = work.userId
    ? await db.from('generation_jobs').select('unlocked_at').eq('id', work.id).maybeSingle()
    : await db.from('org_work_archive').select('unlocked_at').eq('job_id', work.id).maybeSingle()
  if (error) throw new AppError('INTERNAL', 'org work unlock read failed', { cause: new Error(error.message) })
  return copyKindFor({ creditPool: 'free', orgId: 'org', unlockedAt: (data as { unlocked_at: string | null } | null)?.unlocked_at ?? null })
}

async function exists(store: ObjectStore, key: string): Promise<boolean> {
  try {
    return (await store.head(key)) !== null
  } catch {
    return false
  }
}
