import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { callRpc } from '../billing/rpc'
import { serverEnv } from '../env'
import { CLIENT_REQUEST_ID, clientRequestPrefix, type StoredAttempt } from './provider-attempt'
import type { JobCost } from './settlement'

// Seedream recovery D (Owner 2026-12-09: 「先等几分钟再退」): when a user's job ends with a provider
// attempt that may have been billed, its refund waits while /api/cron/ark-recovery looks the image
// up in Ark's call log. The job stays 'running' (credits reserved, the page still shows it as
// generating) until that cron confirms it (image found: charged once) or refunds it (not found by
// the deadline), whichever happens; the stale sweep (15 minutes) remains the last backstop.

// From the hold. The database caps it at 13 minutes after the job started (2072).
export const RECOVERY_HOLD = '8 minutes'
// The same window in ms, and the database's cap (2072): when a job held now is due, for the
// answer the request returns (the database keeps the exact time; polling reads it).
export const RECOVERY_HOLD_MS = 8 * 60_000
const RECOVERY_CAP_MS = 13 * 60_000
export const heldUntil = (createdAt: Date, now = Date.now()) => new Date(Math.min(now + RECOVERY_HOLD_MS, createdAt.getTime() + RECOVERY_CAP_MS))

// The cron can only look calls up with its read-only TLS access key and the log topic; without
// them nothing is held and every failure is refunded at once, as before.
export function arkRecoveryConfigured(env = serverEnv()): boolean {
  return Boolean(env.VOLC_TLS_ACCESS_KEY_ID && env.VOLC_TLS_SECRET_ACCESS_KEY && env.ARK_TLS_TOPIC_ID)
}

// What the cron needs to finish the job the way settlement would have.
export const recoveryNote = z.object({
  error_code: z.string().min(1),
  // The job's own uploads, copied next to a recovered image like any result (T40).
  input_keys: z.array(z.string().min(1)).max(30),
  // A cut-out template keeps its alpha; everything else is stored opaque (job-background).
  keep_alpha: z.boolean(),
  // The upload the photo page's 原图小图 is made from, written only when the image is recovered
  // (a refunded job has no photo page, and the stale sweep cannot delete files). Absent: none.
  preview_key: z.string().min(1).optional(),
  // How many images the call sent (uploads and style references), as Ark bills each one and its
  // log has no usage to say so. 0 on jobs held before this was recorded.
  input_images: z.number().int().nonnegative().default(0),
  // The tier, ratio and photo size the PNG is made to.
  shape: z.object({
    resolution: z.enum(['1k', '2k', '4k']),
    aspect_ratio: z.string().min(1),
    source: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }).nullable(),
  }),
})
export type RecoveryNote = z.infer<typeof recoveryNote>

// Ark answered and billed, then the image did not reach us: its 24-hour link is in Ark's log.
const LOST_IMAGE = new Set(['download_failed', 'deadline_in_body'])

// counted: Ark's answer reached us, so the call's usage and cost are already on the job.
export type RecoverableCall = { clientId: string; counted: boolean }

// The calls of this job whose image may exist at Ark: a try that may have been billed, or one
// that was billed but whose image download failed. Only the ids recorded in this job's own
// attempts, whose prefix is random per settlement (settle-generation); the look-up then keeps only
// log records whose X-Client-Request-Id equals one of them exactly. An id in the old format (the
// first 12 hex of the job id, which a client-supplied job id could steer) is never looked up: such
// a job refunds as before.
export function recoverableCalls(jobId: string, attempts: readonly StoredAttempt[]): RecoverableCall[] {
  const derived = clientRequestPrefix(jobId)
  return attempts
    .filter((attempt) => attempt.maybe_billed || (attempt.billed && LOST_IMAGE.has(attempt.reason)))
    .filter((attempt) => attempt.client_request_id && CLIENT_REQUEST_ID.test(attempt.client_request_id)
      && !(derived && attempt.client_request_id.startsWith(`${derived}-`)))
    .map((attempt) => ({ clientId: attempt.client_request_id!, counted: Boolean(attempt.billed) }))
}

// true: the job is held (still running, refund deferred). false: not running any more, already
// held, or too late in its life to wait; the caller refunds as before.
export async function holdJob(
  db: SupabaseClient,
  input: { jobId: string; note: RecoveryNote; attempts: StoredAttempt[] } & JobCost,
): Promise<boolean> {
  return callRpc(db, 'hold_generation_job', {
    p_job_id: input.jobId,
    p_hold: RECOVERY_HOLD,
    p_recovery: recoveryNote.parse(input.note),
    p_attempts: input.attempts,
    p_provider_usage: input.usage ?? null,
    p_cost_usd: input.costUsd ?? null,
  }, z.boolean())
}
