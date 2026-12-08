import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { loadUserExtras } from './detail-reads'
import type { UserDetailData } from './detail-types'
import { loadUserIdentity, withReferrerContacts } from '../user-identity'
import { getJob, listJobs, type JobsPage } from '../jobs/repository'
import { ledgerPage, loadUser } from './repository'

// Everything the user detail dialog shows (ARCHITECTURE §10.a, T77), read the way the old
// /admin/users/[id] page did: profile and Auth by primary key, the first page of the user's jobs
// (出图记录's own read; the dialog pages and filters it through listUserJobs), one ledger page, then
// the five 「用户详情补全」 blocks, and who the account is (user-identity, shared with the lists). Plain data, so a server action can hand it to the dialog.

const inputSchema = z.object({
  userId: z.string().max(64),
  // The job a lookup landed on, highlighted in the jobs table.
  jobId: z.string().max(64).nullish(),
  codesCursor: z.string().max(400).nullish(),
  cursor: z.string().max(400).nullish(),
})

export type UserDetailRequest = z.infer<typeof inputSchema>

export async function loadUserDetail(db: SupabaseClient, input: unknown, affiliate = false): Promise<UserDetailData | null> {
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return null
  const { userId, jobId, cursor } = parsed.data
  const [user, jobs, ledger] = await Promise.all([loadUser(db, userId, affiliate), firstJobsPage(db, userId, jobId), ledgerPage(db, userId, cursor)])
  if (!user) return null
  // The shared identity read (the same one the lists use), without Auth: loadUser read the contacts.
  const [extras, who] = await Promise.all([loadUserExtras(db, user, parsed.data.codesCursor), loadUserIdentity(db, user.id, { contacts: false })])
  const referrer = await withReferrerContacts(db, who.referrer)
  return { user: { ...user, referrer }, jobs, ledger, ledgerPaged: Boolean(cursor), extras: { ...extras, identity: who.identity, contactEmail: who.contactEmail } }
}

// The first page of the user's jobs, plus the job a lookup landed on (?job=) on top when it is
// older than that page.
async function firstJobsPage(db: SupabaseClient, userId: string, focusJobId: string | null | undefined): Promise<JobsPage> {
  if (!z.uuid().safeParse(userId).success) return { items: [], nextCursor: null }
  const [page, focus] = await Promise.all([listJobs(db, { user: userId }), focusJobId ? getJob(db, focusJobId, userId) : null])
  return focus && !page.items.some((job) => job.id === focus.id) ? { ...page, items: [focus, ...page.items] } : page
}
