import type { BatchCompensateResult } from '../support/batch-compensate'
import { BOARD_COPY } from './board-copy'
import type { AdminJob } from './job-row'

// One line per selected job in the batch compensation dialog, before and after confirming, so
// every job the admin picked is accounted for: the ones that will be (or were) paid, and every
// other one with its reason. Jobs the list already shows as not compensable are never sent; the
// server decides again for the ones that are.

const REASON = BOARD_COPY.batch.reason

export type BatchOutcome = 'will' | BatchCompensateResult['outcome'] | 'notRun'

export type BatchRow = { jobId: string; ref: string; outcome: BatchOutcome; credits?: number; reason?: string }

// Why the list says a job cannot be compensated, or null when it can.
export function skipReason(job: AdminJob): string | null {
  if (job.compensation) return REASON.already
  if (job.status === 'running') return REASON.running
  if (job.status !== 'succeeded') return REASON.failed
  if (job.orgPaid) return REASON.orgPaid
  return null
}

export function planRows(jobs: AdminJob[]): BatchRow[] {
  return jobs.map((job) => {
    const reason = skipReason(job)
    return reason ? { jobId: job.id, ref: job.ref, outcome: 'skipped', reason } : { jobId: job.id, ref: job.ref, outcome: 'will', credits: job.creditsCost }
  })
}

// Selection order; a job sent but missing from the results was not reached (the batch stopped at
// an error before it).
export function resultRows(jobs: AdminJob[], results: BatchCompensateResult[]): BatchRow[] {
  const byId = new Map(results.map((result) => [result.jobId, result]))
  return jobs.map((job) => {
    const reason = skipReason(job)
    if (reason) return { jobId: job.id, ref: job.ref, outcome: 'skipped', reason }
    const result = byId.get(job.id)
    if (!result) return { jobId: job.id, ref: job.ref, outcome: 'notRun', reason: REASON.notRun }
    return { jobId: job.id, ref: job.ref, outcome: result.outcome, credits: result.credits, ...(result.message ? { reason: result.message } : {}) }
  })
}
