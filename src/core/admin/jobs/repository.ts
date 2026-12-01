import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'
import { jobRefRange, jobRefsOrShort } from '@/core/jobs'

import { afterCursor, decodeCursor, PAGE_SIZE, toPage, type Page } from '../cursor'
import { beijingDayStart, likeContains, refFilter, type JobFilters } from './filters'
import { jobColumns, jobRowSchema, toJob, type AdminJob } from './job-row'

// All generation jobs, newest first (ARCHITECTURE §10). Index generation_jobs_created_at_id_idx
// (0160) drives the order, the keyset and the date range; with a user it is
// generation_jobs_user_id_created_at_idx. Status / template / source / model / pool / failure are
// filters on that walk; a reference number (T78) is a range on generation_jobs_pkey; 已补偿 is an
// inner join on job_compensations' primary key, 未补偿 an anti-join on it.

export type { AdminJob } from './job-row'

// Who `user` means: no filter, these ids, or nobody (nothing matched).
export type UserScope = { ids: string[] | null; tooMany: boolean }

const FULL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// admin_list_users answers one page of 50: a fragment matching more is narrowed to those.
const listedUsers = z.object({ total: z.number(), rows: z.array(z.object({ id: z.uuid() })) })

export async function resolveUserScope(db: SupabaseClient, user: string | undefined): Promise<UserScope> {
  if (!user) return { ids: null, tooMany: false }
  if (FULL_UUID.test(user)) return { ids: [user.toLowerCase()], tooMany: false }
  const { data, error } = await db.rpc('admin_list_users', { p_query: user })
  if (error) throw new AppError('INTERNAL', 'jobs user search failed', { cause: new Error(error.message) })
  const found = listedUsers.parse(data)
  return { ids: found.rows.map((row) => row.id), tooMany: found.total > found.rows.length }
}

function baseQuery(db: SupabaseClient, filters: JobFilters, size: number) {
  return db
    .from('generation_jobs')
    .select(jobColumns(filters.comp === 'yes'))
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(size + 1)
}

type Query = ReturnType<typeof baseQuery>

// complexity: one line per filter; splitting it would only hide the list.
// eslint-disable-next-line complexity
function filtered(query: Query, filters: JobFilters, ref: string | null, users: string[] | null): Query {
  let q = query
  if (ref) {
    const { from, to } = jobRefRange(ref)
    q = q.gte('id', from).lte('id', to)
  }
  if (users) q = users.length === 1 ? q.eq('user_id', users[0]!) : q.in('user_id', users)
  if (filters.status) q = q.eq('status', filters.status)
  if (filters.template) q = q.ilike('template_id', likeContains(filters.template))
  if (filters.source) q = q.eq('source', filters.source)
  if (filters.model) q = q.like('provider', `%/${filters.model}`)
  if (filters.pool) q = q.eq('credit_pool', filters.pool)
  if (filters.error) q = q.ilike('error_code', likeContains(filters.error))
  if (filters.comp === 'no') q = q.is('compensation', null)
  if (filters.from) q = q.gte('created_at', beijingDayStart(filters.from))
  if (filters.to) q = q.lt('created_at', beijingDayStart(filters.to, 1))
  const after = decodeCursor(filters.cursor)
  return after ? q.or(afterCursor(after)) : q
}

export type JobsPage = Page<AdminJob> & { userTooMany?: boolean }

// A reference typed with the wrong shape (too short, not hex), or a user nobody matches, finds
// nothing; the filter bar says why. `scope`: the user search already resolved (the page shares it
// with the summary); `size`: rows a page (the CSV export reads bigger pages).
export async function listJobs(db: SupabaseClient, filters: JobFilters, opts: { scope?: UserScope; size?: number } = {}): Promise<JobsPage> {
  const { ref, invalid } = refFilter(filters)
  if (invalid) return { items: [], nextCursor: null }
  const scope = opts.scope ?? (await resolveUserScope(db, filters.user))
  if (scope.ids?.length === 0) return { items: [], nextCursor: null }
  const size = opts.size ?? PAGE_SIZE
  const { data, error } = await filtered(baseQuery(db, filters, size), filters, ref, scope.ids)
  if (error) throw new AppError('INTERNAL', 'generation_jobs list failed', { cause: new Error(error.message) })
  const page = toPage(jobRowSchema.array().parse(data), toJob, size)
  const items = await withOrgFunding(db, await withAdmins(db, await withRefs(db, page.items)))
  return { ...page, items, ...(scope.tooMany ? { userTooMany: true } : {}) }
}

// One job by primary key (a lookup's focus, the detail drawer); scoped to a user when given.
export async function getJob(db: SupabaseClient, jobId: string, userId?: string): Promise<AdminJob | null> {
  if (!z.uuid().safeParse(jobId).success) return null
  let query = db.from('generation_jobs').select(jobColumns()).eq('id', jobId)
  if (userId) query = query.eq('user_id', userId)
  const { data, error } = await query.maybeSingle()
  if (error) throw new AppError('INTERNAL', 'generation_job read failed', { cause: new Error(error.message) })
  if (!data) return null
  const [job] = await withOrgFunding(db, await withAdmins(db, await withRefs(db, [toJob(jobRowSchema.parse(data))])))
  return job ?? null
}

// One more round trip on the primary key: does any other job share a row's first 8 characters?
async function withRefs(db: SupabaseClient, jobs: AdminJob[]): Promise<AdminJob[]> {
  if (jobs.length === 0) return jobs
  const refs = await jobRefsOrShort(db, jobs.map((job) => job.id))
  return jobs.map((job) => ({ ...job, ref: refs.get(job.id) ?? job.ref }))
}

// The admins who compensated jobs on the page, read live from Auth (never copied): a handful of
// distinct ids at most, usually one.
async function withAdmins(db: SupabaseClient, jobs: AdminJob[]): Promise<AdminJob[]> {
  const ids = [...new Set(jobs.flatMap((job) => (job.compensation?.adminId ? [job.compensation.adminId] : [])))]
  if (ids.length === 0) return jobs
  const users = await Promise.all(ids.map((id) => db.auth.admin.getUserById(id)))
  const names = new Map(ids.map((id, i) => [id, users[i]?.data.user?.email || users[i]?.data.user?.phone || null]))
  return jobs.map((job) => (job.compensation?.adminId ? { ...job, compensation: { ...job.compensation, admin: names.get(job.compensation.adminId) ?? null } } : job))
}

// Which org works the org actually paid for: their reserve debit drew on the org's credits (the
// same test as admin_compensate_job). Both tables are keyed by the debit key, so this is two
// primary-key reads for the page's org works only (none on most pages).
async function withOrgFunding(db: SupabaseClient, jobs: AdminJob[]): Promise<AdminJob[]> {
  const keys = jobs.filter((job) => job.orgWork).map((job) => `job:${job.id}:reserve`)
  if (keys.length === 0) return jobs
  const reads = await Promise.all(['org_held_draws', 'org_promo_draws'].map((table) => db.from(table).select('debit_key').in('debit_key', keys)))
  const funded = new Set<string>()
  for (const { data, error } of reads) {
    if (error) throw new AppError('INTERNAL', 'org draws read failed', { cause: new Error(error.message) })
    for (const row of z.array(z.object({ debit_key: z.string() })).parse(data)) funded.add(row.debit_key)
  }
  return jobs.map((job) => (job.orgWork ? { ...job, orgPaid: funded.has(`job:${job.id}:reserve`) } : job))
}

// Filter dropdown: every template id and name. A handful of rows.
export async function listTemplateOptions(db: SupabaseClient): Promise<{ id: string; name: string }[]> {
  const { data, error } = await db.from('templates').select('id, name').order('sort_order').order('id')
  if (error) throw new AppError('INTERNAL', 'templates options failed', { cause: new Error(error.message) })
  return z.array(z.object({ id: z.string(), name: z.string() })).parse(data)
}
