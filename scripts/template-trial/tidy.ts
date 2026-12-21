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
const CHUNK = 200

function fail(what: string): never {
  throw new Error(`tidy: ${what} failed`)
}

async function idsOf(query: PromiseLike<{ data: { id?: string; photo_id?: string | null }[] | null; error: unknown }>, field: 'id' | 'photo_id') {
  const { data, error } = await query
  if (error) fail(`read ${field}`)
  return new Set((data ?? []).map(row => row[field]).filter((id): id is string => typeof id === 'string'))
}

// Runs: older than 30 days, not a cover, not running. Photos: unused for 30 days, not used by this
// run, a prompt-lab run or a cover run (the panel's rules).
async function trimAged(db: SupabaseClient, keepPhotos: ReadonlySet<string>) {
  const cutoff = new Date(Date.now() - KEEP_DAYS * DAY_MS).toISOString()
  const runs = await db.from('admin_test_runs').delete({ count: 'exact' })
    .lt('created_at', cutoff).is('cover_set_at', null).neq('status', 'running')
  if (runs.error) fail('delete runs')

  const aged = await idsOf(db.from('admin_test_photos').select('id').lt('last_used_at', cutoff), 'id')
  const inLab = await idsOf(db.from('prompt_lab_runs').select('photo_id').not('photo_id', 'is', null), 'photo_id')
  const inCover = await idsOf(db.from('admin_test_runs').select('photo_id').not('cover_set_at', 'is', null).not('photo_id', 'is', null), 'photo_id')
  const doomed = [...aged].filter(id => !keepPhotos.has(id) && !inLab.has(id) && !inCover.has(id))
  let photos = 0
  for (let i = 0; i < doomed.length; i += CHUNK) {
    const { count, error } = await db.from('admin_test_photos').delete({ count: 'exact' })
      .in('id', doomed.slice(i, i + CHUNK)).lt('last_used_at', cutoff)
    if (error) fail('delete photos')
    photos += count ?? 0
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
