import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { noteGenerationFailure } from '../alerts'
import { z } from 'zod'

import { callRpc } from '../billing/rpc'
import { AppError } from '../errors'
import { logger } from '../logger'
import { scheduleScreen } from '../moderation'
import { opaquePng, type ObjectStore } from '../storage'
import { inputPreviewKeyFor, outputKeyFor, protectedCopyKeysFor, workThumbKeysFor } from '../storage/keys'
import { jobCostUsd } from './job-cost'
import { jobRowSchema, type Job } from './job-schema'
import { storedAttempts, type StoredAttempt } from './provider-attempt'
import { providerUsage, type ProviderUsage } from './provider-usage'
import { recoverableIds, recoveryNote, type RecoveryNote } from './recovery-hold'
import { storeOutput } from './settle-generation'
import { confirmJob, refundJob } from './settlement'
import { totalUsage } from './usage-total'

// /api/cron/ark-recovery (seedream recovery D): every held job ends in exactly one of
//   - recovered: the image Ark made is found in its call log, stored and confirmed (charged once);
//   - refunded: past its recovery_until with no image, refunded once with its original error;
//   - left: still inside its window (or the log could not be read), looked at again next minute.
// Ends only through confirm_job / refund_job, so a concurrent run, the stale sweep or a job that
// vanished (account deleted) cannot make it both or neither. Slots are not touched: the request
// that held the job released its own generation slot when it returned.

export const RECOVERY_BATCH = 10
// Longer than one run (maxDuration 60 s), so a job is looked at by one run at a time.
export const RECOVERY_LEASE = '70 seconds'

// heldUsage: what the job's failed tries had already cost when it was held.
export type HeldJob = Job & { recoveryUntil: Date; note: RecoveryNote | null; attempts: StoredAttempt[]; heldUsage: ProviderUsage | null }

// What Ark's log holds for the job's possibly billed calls: each billed call's usage, and the
// image of one of them when it could be fetched. Throws when the log cannot be read.
export type LookUp = (job: HeldJob, clientIds: string[]) => Promise<{ usages: ProviderUsage[]; image: Uint8Array | null }>

export type RecoveryDeps = { db: SupabaseClient; store: ObjectStore; lookUp: LookUp; now: () => Date }

export type RecoveryOutcome = 'recovered' | 'refunded' | 'left' | 'settled_elsewhere' | 'lookup_failed'

function heldJob(row: Record<string, unknown>): HeldJob {
  const note = recoveryNote.safeParse(row.recovery)
  return {
    ...jobRowSchema.parse(row),
    recoveryUntil: new Date(String(row.recovery_until)),
    note: note.success ? note.data : null,
    attempts: storedAttempts.catch([]).parse(row.provider_attempts ?? []),
    heldUsage: providerUsage.nullable().catch(null).parse(row.provider_usage ?? null),
  }
}

// JOB_ALREADY_SETTLED (CONFLICT) or JOB_NOT_FOUND: someone else ended it, or it is gone.
const endedElsewhere = (error: unknown) => error instanceof AppError && (error.code === 'CONFLICT' || error.code === 'NOT_FOUND')

// Usage of the tries already counted at hold time plus every billed call found in the log.
function costOf(job: HeldJob, found: ProviderUsage[]) {
  const usage = totalUsage(job.heldUsage ? [job.heldUsage, ...found] : found, null)
  return { usage, costUsd: usage ? jobCostUsd(usage, null) : null }
}

async function quietly(store: ObjectStore, keys: readonly string[]) {
  await Promise.all(keys.map((key) => store.delete(key).catch(() => undefined)))
}

async function deliver(deps: RecoveryDeps, job: HeldJob, note: RecoveryNote, image: Uint8Array, usages: ProviderUsage[]): Promise<RecoveryOutcome> {
  const key = outputKeyFor(job.userId, job.id)
  const bytes = note.keep_alpha ? image : await opaquePng(image)
  const kept = await storeOutput(deps.store, job, { key, bytes, contentType: 'image/png' }, note.input_keys)
  try {
    const settled = await confirmJob(deps.db, { jobId: job.id, outputKey: key, keptInputs: kept, ...costOf(job, usages) })
    scheduleScreen(settled)
    return 'recovered'
  } catch (error) {
    if (!endedElsewhere(error)) throw error
    // Refunded (or deleted) meanwhile: the image must not outlive a job that is not a work.
    await quietly(deps.store, [key, ...kept, ...workThumbKeysFor(job.userId, job.id), ...protectedCopyKeysFor(job.userId, job.id)])
    return 'settled_elsewhere'
  }
}

async function refund(deps: RecoveryDeps, job: HeldJob, errorCode: string, usages: ProviderUsage[]): Promise<RecoveryOutcome> {
  try {
    await refundJob(deps.db, { jobId: job.id, errorCode, ...costOf(job, usages) })
  } catch (error) {
    if (!endedElsewhere(error)) throw error
    return 'settled_elsewhere'
  }
  // Written when the job was held (run-generation keeps it for a success); a failed job has none.
  await quietly(deps.store, [inputPreviewKeyFor(job.userId, job.id)])
  noteGenerationFailure()
  return 'refunded'
}

export async function settleHeldJob(deps: RecoveryDeps, job: HeldJob): Promise<RecoveryOutcome> {
  const ids = recoverableIds(job.attempts)
  const note = job.note
  // Nothing to look up (should not happen: hold requires both): end it the way it would have.
  if (!note || ids.length === 0) return refund(deps, job, note?.error_code ?? 'PROVIDER_ERROR', [])
  let found: Awaited<ReturnType<LookUp>>
  try {
    found = await deps.lookUp(job, ids)
  } catch (error) {
    // The log could not be read: nothing is settled; next minute, or the stale sweep, ends it.
    logger.warn('ark recovery lookup failed', { jobId: job.id, error: error instanceof Error ? error.message : 'unknown' })
    return 'lookup_failed'
  }
  if (found.image) return deliver(deps, job, note, found.image, found.usages)
  if (deps.now() >= job.recoveryUntil) return refund(deps, job, note.error_code, found.usages)
  return 'left'
}

// One cron run: at most RECOVERY_BATCH held jobs, each leased to this run.
export async function runHeldRecovery(deps: RecoveryDeps): Promise<Record<RecoveryOutcome, number>> {
  const rows = await callRpc(deps.db, 'claim_held_generation_jobs', { p_limit: RECOVERY_BATCH, p_lease: RECOVERY_LEASE },
    z.array(z.record(z.string(), z.unknown())))
  const tally: Record<RecoveryOutcome, number> = { recovered: 0, refunded: 0, left: 0, settled_elsewhere: 0, lookup_failed: 0 }
  const outcomes = await Promise.allSettled(rows.map((row) => settleHeldJob(deps, heldJob(row))))
  outcomes.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') {
      tally[outcome.value]++
      if (outcome.value !== 'left') logger.info('ark recovery', { jobId: String(rows[index]!.id), outcome: outcome.value })
    } else {
      // A store or database error: the job is still running and is tried again after the lease.
      logger.error('ark recovery failed', { jobId: String(rows[index]!.id), error: outcome.reason })
      tally.lookup_failed++
    }
  })
  return tally
}
