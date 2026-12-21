import type { SupabaseClient } from '@supabase/supabase-js'

import type { ObjectStore } from '../../src/core/storage'
import { drainRemovals } from '../../src/modules/image/test-run/remove-assets'

// The age half of the test-run panel's cleanup (0786), run by the script too: most trials come
// from here and the panel is rarely opened, so without it the test bucket only ever grew (12-21:
// 6.4 GB of admin-tests/ in shotviva-preview, 1412 rows past 30 days). Only the 30-day rule: the
// panel's 「newest 50 per template」 trim would delete results of the version being tuned right
// after a run, and the next run of the batch would pay to make them again. It runs after the
// results are in .local/trials. Deleting a row queues its files (trigger, 1105); each drain removes
// up to 100 and the loop stops when the queue is empty or a round leaves files behind (the panel
// or a later run retries them).

type Deps = { db: SupabaseClient; store: ObjectStore }

export type TidyOps = {
  trim: (db: SupabaseClient, keepPhotos: ReadonlySet<string>) => Promise<{ runs: number; photos: number }>
  drain: (deps: Deps) => Promise<number>
  queued: (db: SupabaseClient) => Promise<number>
}

const DAY_MS = 86_400_000
const KEEP_DAYS = 30
const MAX_ROUNDS = 100

function fail(what: string): never {
  throw new Error(`tidy: ${what} failed`)
}

const PAGE = 1000 // PostgREST's max_rows (supabase/config.toml)
const CHUNK = 50

type Rows = PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>

async function read(query: Rows, what: string) {
  const { data, error } = await query
  if (error) fail(`read ${what}`)
  return data ?? []
}

async function agedPhotoIds(db: SupabaseClient, cutoff: string) {
  const ids: string[] = []
  for (let from = 0; ; from += PAGE) {
    const rows = await read(db.from('admin_test_photos').select('id').lt('last_used_at', cutoff).order('id').range(from, from + PAGE - 1), 'photos')
    ids.push(...rows.map(row => String(row.id)))
    if (rows.length < PAGE) return ids
  }
}

// The photos of `chunk` a prompt-lab run or a cover run still uses. A capped read could miss one,
// so a full page keeps the whole chunk (deleting a photo a prompt-lab run uses fails on its FK).
async function stillUsed(db: SupabaseClient, chunk: string[]) {
  const lab = await read(db.from('prompt_lab_runs').select('photo_id').in('photo_id', chunk).limit(PAGE), 'prompt-lab photos')
  const cover = await read(db.from('admin_test_runs').select('photo_id').in('photo_id', chunk).not('cover_set_at', 'is', null).limit(PAGE), 'cover photos')
  if (lab.length >= PAGE || cover.length >= PAGE) return new Set(chunk)
  return new Set([...lab, ...cover].map(row => String(row.photo_id)))
}

// Runs: older than 30 days, not a cover, not running. Photos: unused for 30 days, not used by this
// run, a prompt-lab run or a cover run (the panel's rules). A chunk that fails is left for later.
async function trimAged(db: SupabaseClient, keepPhotos: ReadonlySet<string>) {
  const cutoff = new Date(Date.now() - KEEP_DAYS * DAY_MS).toISOString()
  const runs = await db.from('admin_test_runs').delete({ count: 'exact' })
    .lt('created_at', cutoff).is('cover_set_at', null).neq('status', 'running')
  if (runs.error) fail('delete runs')

  const aged = (await agedPhotoIds(db, cutoff)).filter(id => !keepPhotos.has(id))
  let photos = 0
  for (let i = 0; i < aged.length; i += CHUNK) {
    const chunk = aged.slice(i, i + CHUNK)
    const used = await stillUsed(db, chunk)
    const doomed = chunk.filter(id => !used.has(id))
    if (!doomed.length) continue
    // last_used_at again: a prompt-lab run that starts meanwhile bumps it.
    const { count, error } = await db.from('admin_test_photos').delete({ count: 'exact' }).in('id', doomed).lt('last_used_at', cutoff)
    if (!error) photos += count ?? 0
  }
  return { runs: runs.count ?? 0, photos }
}

async function queuedRemovals(db: SupabaseClient): Promise<number> {
  const { count, error } = await db.from('admin_test_asset_removals').select('object_key', { count: 'exact', head: true })
  if (error) fail('count queue')
  return count ?? 0
}

const defaults: TidyOps = { trim: trimAged, drain: drainRemovals, queued: queuedRemovals }

export async function tidyTestRuns(deps: Deps, keepPhotos: ReadonlySet<string>, ops: TidyOps = defaults) {
  const removed = await ops.trim(deps.db, keepPhotos)
  let left = await ops.queued(deps.db)
  for (let round = 0; left > 0 && round < MAX_ROUNDS; round++) {
    const failed = await ops.drain(deps)
    left = await ops.queued(deps.db)
    if (failed > 0) break
  }
  return { ...removed, left }
}
