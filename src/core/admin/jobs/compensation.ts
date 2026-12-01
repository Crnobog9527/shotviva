import { z } from 'zod'

// A job's compensation (job_compensations, 2047), embedded in the jobs read: one-to-one on the
// job's primary key, so PostgREST hands back an object or null. A list that runs before the
// migration fails loudly rather than showing every job as uncompensated.

export const compensationColumn = (inner: boolean) =>
  `compensation:job_compensations${inner ? '!inner' : ''}(credits, pool, admin_id, created_at)`

export const compensationSchema = z
  .object({ credits: z.number(), pool: z.enum(['free', 'paid']), admin_id: z.uuid().nullable(), created_at: z.string() })
  .nullable()
  .optional()
  .transform((value) => value ?? null)

// admin: the admin's email (or phone), filled after the read; null when the compensation predates
// the table (who paid it was never recorded) or the account is gone.
export type JobCompensation = { credits: number; pool: 'free' | 'paid'; at: string; adminId: string | null; admin: string | null }
