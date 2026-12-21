import type { SupabaseClient } from '@supabase/supabase-js'

import type { ObjectStore } from '../../src/core/storage'
import { drainRemovals } from '../../src/modules/image/test-run/remove-assets'
import { cleanupTestRuns } from '../../src/modules/image/test-run/test-run-store'

// The test-run panel's 30-day cleanup (0786), run by the script as well: most trials come from here
// and the panel is rarely opened, so without this the test bucket only ever grows (12-21: 6.4 GB of
// admin-tests/ in shotviva-preview, 1412 rows past 30 days). It runs after the results are
// downloaded to .local/trials, so nothing this run made is lost. Each drain removes up to 100
// queued files; it stops when the queue is empty or a round leaves files behind (a later run or
// the panel retries them).

type Deps = { db: SupabaseClient; store: ObjectStore }

export type TidyOps = {
  cleanup: (db: SupabaseClient, actorId: string) => Promise<string[]>
  drain: (deps: Deps) => Promise<number>
  queued: (db: SupabaseClient) => Promise<number>
}

const MAX_ROUNDS = 100

async function queuedRemovals(db: SupabaseClient): Promise<number> {
  const { count, error } = await db.from('admin_test_asset_removals').select('object_key', { count: 'exact', head: true })
  if (error) throw new Error('queue count failed')
  return count ?? 0
}

const defaults: TidyOps = { cleanup: cleanupTestRuns, drain: drainRemovals, queued: queuedRemovals }

export async function tidyTestRuns(deps: Deps, actorId: string, ops: TidyOps = defaults) {
  const removed = (await ops.cleanup(deps.db, actorId)).length
  let left = await ops.queued(deps.db)
  for (let round = 0; left > 0 && round < MAX_ROUNDS; round++) {
    const failed = await ops.drain(deps)
    left = await ops.queued(deps.db)
    if (failed > 0) break
  }
  return { removed, left }
}
