import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'

// "补偿这一单" (ARCHITECTURE §10, T25): give back what one succeeded job cost, into the pool
// it was charged from. admin_compensate_job (2047) does it in one transaction: it locks the job,
// reads cost, pool and owner from the database (never from the browser), writes the ledger row
// under the fixed key 'comp:<job>' and the job_compensations row naming the admin. A second click,
// a second admin tab or a batch that repeats a job pays nothing and answers applied=false.

export const compensationKey = (jobId: string) => `comp:${jobId}`

export const COMPENSATE_ERRORS = {
  notFound: '任务不存在。',
  notSucceeded: '只有成功的任务可以补偿；失败的任务已经自动退回。',
  orgPaid: '企业作品由企业积分支付，不能补偿到成员自己的余额。',
  notAdmin: '只有管理员可以补偿。',
} as const

const ERROR_CODES = {
  JOB_NOT_FOUND: ['NOT_FOUND', COMPENSATE_ERRORS.notFound],
  JOB_NOT_SUCCEEDED: ['CONFLICT', COMPENSATE_ERRORS.notSucceeded],
  JOB_ORG_PAID: ['CONFLICT', COMPENSATE_ERRORS.orgPaid],
  NOT_ADMIN: ['FORBIDDEN', COMPENSATE_ERRORS.notAdmin],
} as const

const resultSchema = z.object({ applied: z.boolean(), credits: z.number().int().positive(), pool: z.enum(['free', 'paid']) })

export type Compensation = z.infer<typeof resultSchema>

export async function compensateJob(db: SupabaseClient, actorId: string, jobId: unknown): Promise<Compensation> {
  const id = z.uuid().safeParse(jobId)
  if (!id.success) throw new AppError('INVALID_INPUT', COMPENSATE_ERRORS.notFound)
  const { data, error } = await db.rpc('admin_compensate_job', { p_actor: actorId, p_job_id: id.data })
  if (error) {
    const known = Object.entries(ERROR_CODES).find(([code]) => error.message.includes(code))
    if (known) throw new AppError(known[1][0], known[1][1])
    throw new AppError('INTERNAL', 'compensate failed', { cause: new Error(error.message) })
  }
  return resultSchema.parse(data)
}
