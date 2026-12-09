import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { noteGenerationFailure } from '../alerts'
import { z } from 'zod'

import { callRpc } from '../billing/rpc'
import { AppError } from '../errors'
import { logger } from '../logger'
import { scheduleScreen } from '../moderation'
import { opaquePng, writeInputPreview, type ObjectStore } from '../storage'
import { inputPreviewKeyFor, outputKeyFor, protectedCopyKeysFor, workThumbKeysFor } from '../storage/keys'
import { jobRowSchema, type Job } from './job-schema'
import { storedAttempts, type StoredAttempt } from './provider-attempt'
import { providerUsage, type ProviderUsage } from './provider-usage'
import { recoverableCalls, recoveryNote, type RecoverableCall, type RecoveryNote } from './recovery-hold'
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

// Small: each recovered image is decoded and stored inside the run's 60 s (maxDuration), after a
// look-up capped at ARK_LOOKUP_MS (ark-log-recovery).
export const RECOVERY_BATCH = 5
// Longer than one run (maxDuration 60 s), so a job is looked at by one run at a time.
export const RECOVERY_LEASE = '70 seconds'

// heldUsage: what the job's failed tries had already cost when it was held.
// heldCostUsd: the cost_usd written at hold time (the tries whose answers reached us).
export type HeldJob = Job & {
  recoveryUntil: Date; note: RecoveryNote | null; attempts: StoredAttempt[]; heldUsage: ProviderUsage | null; heldCostUsd: number | null
}

// What Ark's log holds for the job's calls: each billed call's usage (by client id), the image of
// one of them when it could be fetched, and refused: every call is in the log and Ark answered each
// with an error (nothing made, nothing to wait for). Throws when the log cannot be read.
export type FoundUsage = { clientId: string; usage: ProviderUsage }
export type Found = { usages: FoundUsage[]; image: Uint8Array | null; refused: boolean }
export type LookUp = (job: HeldJob, clientIds: string[]) => Promise<Found>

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
    heldCostUsd: z.coerce.number().finite().nonnegative().nullable().catch(null).parse(row.cost_usd ?? null),
  }
}

// JOB_ALREADY_SETTLED (CONFLICT) or JOB_NOT_FOUND: someone else ended it, or it is gone.
const endedElsewhere = (error: unknown) => error instanceof AppError && (error.code === 'CONFLICT' || error.code === 'NOT_FOUND')

const round6 = (value: number) => Math.round(value * 1e6) / 1e6

// Usage and cost: what was on the job at hold time, plus every billed call found in the log that
// was not already counted there (a call whose answer reached us but whose image did not).
// The added cost is the list cost the log's usage was priced at; when one is missing the hold-time
// cost stays as it was rather than becoming unknown.
export function costOf(job: HeldJob, found: readonly FoundUsage[], calls: readonly RecoverableCall[]) {
  const counted = new Set(calls.filter((call) => call.counted).map((call) => call.clientId))
  const fresh = found.filter((entry) => !counted.has(entry.clientId)).map((entry) => entry.usage)
  const usage = totalUsage(job.heldUsage ? [job.heldUsage, ...fresh] : fresh, null)
  const priced = fresh.every((entry) => entry.list_cost_usd !== undefined || !entry.generated_images)
  const added = fresh.reduce((sum, entry) => sum + (entry.list_cost_usd ?? 0), 0)
  if (!priced || fresh.length === 0) return { usage, costUsd: job.heldCostUsd }
  return { usage, costUsd: round6((job.heldCostUsd ?? 0) + added) }
}

async function quietly(store: ObjectStore, keys: readonly string[]) {
  await Promise.all(keys.map((key) => store.delete(key).catch(() => undefined)))
}

// The photo page's 原图小图, made now that the job is a work (run-generation skipped it while the
// job was held). Best effort, as for a live success: a missing preview never fails the delivery.
async function keepPreview(store: ObjectStore, job: HeldJob, note: RecoveryNote) {
  if (!note.preview_key) return
  try {
    await writeInputPreview(store, { userId: job.userId, jobId: job.id, bytes: await store.get(note.preview_key) })
  } catch (error) {
    logger.warn('recovered job preview not written', { jobId: job.id, error: error instanceof Error ? error.message : 'unknown' })
  }
}

async function deliver(deps: RecoveryDeps, job: HeldJob, note: RecoveryNote, found: Found, calls: RecoverableCall[]): Promise<RecoveryOutcome> {
  const image = found.image!
  const key = outputKeyFor(job.userId, job.id)
  const bytes = note.keep_alpha ? image : await opaquePng(image)
  const kept = await storeOutput(deps.store, job, { key, bytes, contentType: 'image/png' }, note.input_keys)
  try {
    const settled = await confirmJob(deps.db, { jobId: job.id, outputKey: key, keptInputs: kept, ...costOf(job, found.usages, calls) })
    scheduleScreen(settled)
    await keepPreview(deps.store, job, note)
    return 'recovered'
  } catch (error) {
    if (!endedElsewhere(error)) throw error
    // Refunded (or deleted) meanwhile: the image must not outlive a job that is not a work.
    await quietly(deps.store, [key, ...kept, ...workThumbKeysFor(job.userId, job.id), ...protectedCopyKeysFor(job.userId, job.id)])
    return 'settled_elsewhere'
  }
}

async function refund(deps: RecoveryDeps, job: HeldJob, errorCode: string, usages: FoundUsage[], calls: RecoverableCall[]): Promise<RecoveryOutcome> {
  try {
    await refundJob(deps.db, { jobId: job.id, errorCode, ...costOf(job, usages, calls) })
  } catch (error) {
    if (!endedElsewhere(error)) throw error
    return 'settled_elsewhere'
  }
  // Only jobs held before previews moved to delivery have one here; a failed job has none.
  await quietly(deps.store, [inputPreviewKeyFor(job.userId, job.id)])
  noteGenerationFailure()
  return 'refunded'
}

export async function settleHeldJob(deps: RecoveryDeps, job: HeldJob): Promise<RecoveryOutcome> {
  const calls = recoverableCalls(job.id, job.attempts)
  const note = job.note
  // Nothing to look up (should not happen: hold requires both): end it the way it would have.
  if (!note || calls.length === 0) return refund(deps, job, note?.error_code ?? 'PROVIDER_ERROR', [], calls)
  let found: Found
  try {
    found = await deps.lookUp(job, calls.map((call) => call.clientId))
  } catch (error) {
    // The log could not be read: nothing is settled; next minute, or the stale sweep, ends it.
    logger.warn('ark recovery lookup failed', { jobId: job.id, error: error instanceof Error ? error.message : 'unknown' })
    return 'lookup_failed'
  }
  if (found.image) return deliver(deps, job, note, found, calls)
  // Ark refused every call (nothing was made), or the window is over: refund now.
  if (found.refused || deps.now() >= job.recoveryUntil) return refund(deps, job, note.error_code, found.usages, calls)
  return 'left'
}

// One cron run: at most RECOVERY_BATCH held jobs, each leased to this run.
export async function runHeldRecovery(deps: RecoveryDeps): Promise<Record<RecoveryOutcome, number>> {
  const rows = await callRpc(deps.db, 'claim_held_generation_jobs', { p_limit: RECOVERY_BATCH, p_lease: RECOVERY_LEASE },
    z.array(z.record(z.string(), z.unknown())))
  const tally: Record<RecoveryOutcome, number> = { recovered: 0, refunded: 0, left: 0, settled_elsewhere: 0, lookup_failed: 0 }
  // Parsed inside each job's own promise: one unreadable row fails that job only.
  const outcomes = await Promise.allSettled(rows.map(async (row) => settleHeldJob(deps, heldJob(row))))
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
