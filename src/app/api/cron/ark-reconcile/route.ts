import { notifyOwnerNow } from '@/core/alerts'
import { createAdminSupabase } from '@/core/auth/supabase-admin'
import { authorizedCron } from '@/core/cron/authorized'
import { serverEnv } from '@/core/env'
import { runArkReconcile } from '@/core/jobs/ark-reconcile'
import { logger } from '@/core/logger'
import { arkHourlyRequests } from '@/core/volc/ark-usage'

// Vercel cron, daily 01:30 UTC (09:30 Beijing): yesterday's Ark billing for the production API
// key against the images our jobs recorded (seedream recovery E). Bearer CRON_SECRET only.
// Read-only; without its three env values it answers { skipped } and calls nothing.
export const maxDuration = 60

function arkUsage() {
  const env = serverEnv()
  const accessKeyId = env.VOLC_ARK_USAGE_ACCESS_KEY_ID
  const secretAccessKey = env.VOLC_ARK_USAGE_SECRET_ACCESS_KEY
  const apikeyId = env.ARK_RECONCILE_APIKEY_ID
  if (!accessKeyId || !secretAccessKey || !apikeyId) return null
  return (day: string) => arkHourlyRequests({ credentials: { accessKeyId, secretAccessKey }, apikeyId, day }, { fetch, now: () => new Date() })
}

export async function GET(request: Request) {
  if (!authorizedCron(request)) return new Response(null, { status: 401 })
  try {
    const summary = await runArkReconcile({ db: createAdminSupabase(), arkUsage: arkUsage(), alert: notifyOwnerNow, now: () => new Date() })
    logger.info('ark.reconcile', summary)
    return Response.json(summary)
  } catch (error) {
    // The error carries an HTTP status or a parse message only, never a key.
    logger.error('ark reconciliation failed', { error: error instanceof Error ? error.message : 'unknown' })
    return new Response(null, { status: 500 })
  }
}
