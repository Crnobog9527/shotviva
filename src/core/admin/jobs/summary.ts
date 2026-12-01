import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'
import { jobRefRange } from '@/core/jobs'

import { beijingDayStart, refFilter, type JobFilters } from './filters'

// The filtered set at a glance (admin_jobs_summary, 2048): the same predicates as the list, over
// every page. Cost is admin-only data; the function is service_role only.

const summarySchema = z.object({
  jobs: z.number(),
  credits: z.number(),
  cost_usd: z.coerce.number(),
  failed: z.number(),
  compensated: z.number(),
  compensated_credits: z.number(),
})

export type JobsSummary = { jobs: number; credits: number; costUsd: number; failed: number; compensated: number; compensatedCredits: number }

const EMPTY: JobsSummary = { jobs: 0, credits: 0, costUsd: 0, failed: 0, compensated: 0, compensatedCredits: 0 }

// Filters passed to the function as typed (the list applies the same ones).
const PLAIN = ['status', 'template', 'source', 'model', 'pool', 'comp', 'error'] as const

const dateArgs = (filters: JobFilters) => ({
  p_from: filters.from ? beijingDayStart(filters.from) : null,
  p_to: filters.to ? beijingDayStart(filters.to, 1) : null,
})

// users: the ids the user search resolved (null: no user filter; empty: nobody matched).
export async function loadJobsSummary(db: SupabaseClient, filters: JobFilters, users: string[] | null): Promise<JobsSummary> {
  const { ref, invalid } = refFilter(filters)
  if (invalid || users?.length === 0) return EMPTY
  const range = ref ? jobRefRange(ref) : null
  const { data, error } = await db.rpc('admin_jobs_summary', {
    p_users: users,
    ...Object.fromEntries(PLAIN.map((key) => [`p_${key}`, filters[key] ?? null])),
    ...dateArgs(filters),
    p_id_from: range?.from ?? null,
    p_id_to: range?.to ?? null,
  })
  if (error) throw new AppError('INTERNAL', 'jobs summary failed', { cause: new Error(error.message) })
  const row = summarySchema.parse(data)
  return { jobs: row.jobs, credits: row.credits, costUsd: row.cost_usd, failed: row.failed, compensated: row.compensated, compensatedCredits: row.compensated_credits }
}
