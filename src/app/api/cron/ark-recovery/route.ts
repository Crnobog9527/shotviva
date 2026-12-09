import { createAdminSupabase } from '@/core/auth/supabase-admin'
import { authorizedCron } from '@/core/cron/authorized'
import { serverEnv } from '@/core/env'
import { runHeldRecovery } from '@/core/jobs/held-recovery'
import { arkRecoveryConfigured } from '@/core/jobs/recovery-hold'
import { logger } from '@/core/logger'
import { r2Store } from '@/core/storage/r2-store'
import { arkLookUp } from '@/modules/image'

// Vercel cron, every minute (seedream recovery D): settles the jobs held because Ark may have
// billed an image whose answer never reached us. Up to RECOVERY_BATCH jobs a run, each leased to
// this run. Bearer CRON_SECRET only. Without its TLS env values it answers { skipped } and calls
// nothing (and nothing is held: settlement refunds at once). Keys are read from env, never logged.
export const maxDuration = 60

export async function GET(request: Request) {
  if (!authorizedCron(request)) return new Response(null, { status: 401 })
  const env = serverEnv()
  if (!arkRecoveryConfigured(env)) return Response.json({ skipped: 'not_configured' })
  const db = createAdminSupabase()
  const search = {
    credentials: { accessKeyId: env.VOLC_TLS_ACCESS_KEY_ID!, secretAccessKey: env.VOLC_TLS_SECRET_ACCESS_KEY! },
    topicId: env.ARK_TLS_TOPIC_ID!,
  }
  const now = () => new Date()
  try {
    const tally = await runHeldRecovery({ db, store: r2Store(), now, lookUp: arkLookUp(search, { db, fetch, now, cnyPerUsd: env.CNY_PER_USD }) })
    if (tally.recovered + tally.refunded + tally.settled_elsewhere + tally.lookup_failed > 0) logger.info('ark.recovery', tally)
    return Response.json(tally)
  } catch (error) {
    logger.error('ark recovery run failed', { error: error instanceof Error ? error.message : 'unknown' })
    return new Response(null, { status: 500 })
  }
}
