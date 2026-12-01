import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'

import { compensateJob } from './compensate'

// 批量补偿 (Owner 2026-12-01): each job goes through the same single-job path as the row button
// (admin_compensate_job: locked job row, one payout per job), one at a time, and every job gets its
// own outcome: paid, already paid (nothing paid again), or skipped with the reason (not succeeded,
// org-paid, gone). One failure never stops the rest; an unexpected error stops the batch there and
// reports what was done so far, so nothing is paid twice by a retry either way.

export const BATCH_COMPENSATE_MAX = 50

export type BatchCompensateResult = { jobId: string; outcome: 'applied' | 'already' | 'skipped' | 'error'; credits?: number; message?: string }

const inputSchema = z.array(z.uuid()).min(1).max(BATCH_COMPENSATE_MAX)

export async function compensateJobs(db: SupabaseClient, actorId: string, jobIds: unknown): Promise<BatchCompensateResult[]> {
  const parsed = inputSchema.safeParse(jobIds)
  if (!parsed.success) throw new AppError('INVALID_INPUT', `一次最多补偿 ${BATCH_COMPENSATE_MAX} 单。`)
  const results: BatchCompensateResult[] = []
  for (const jobId of new Set(parsed.data)) {
    try {
      const done = await compensateJob(db, actorId, jobId)
      results.push({ jobId, outcome: done.applied ? 'applied' : 'already', credits: done.credits })
    } catch (error) {
      if (error instanceof AppError && error.code !== 'INTERNAL') {
        // Not an admin: every other job would say the same.
        if (error.code === 'FORBIDDEN') throw error
        results.push({ jobId, outcome: 'skipped', message: error.message })
      } else {
        results.push({ jobId, outcome: 'error', message: '读取或写入失败，后面的单没有处理，请稍后重试。' })
        break
      }
    }
  }
  return results
}
