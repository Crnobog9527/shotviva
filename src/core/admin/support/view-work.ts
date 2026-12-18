import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { callRpc } from '@/core/billing'
import { AppError } from '@/core/errors'
import { logger } from '@/core/logger'
import { protectedWorkCopy, type ObjectStore } from '@/core/storage'
import { workMarkFor, type WorkMark } from '@/core/storage/rules'
import { storedSlotOrder } from '@/core/templates/image-slots'

import { EMPTY_USER_INPUT, readUserInput, sourceWorkLink, type WorkUserInput } from './view-work-input'

// Admin "查看作品" (ARCHITECTURE §10, T25). admin_view_work writes the view_work audit row and
// returns the job's keys in the same call, so no view goes unrecorded. The output is the clean
// original (no watermark, whatever the pool); for a marked work `served` is also signed: the
// protected copy its owner is actually given (storage/protected-copy.ts, the same one the share
// pages hand out), so an admin can see the mark the user sees (Owner 2026-12-18). The input is the copy kept with the work (T40,
// outputs/…-in-1) when there is one; works made before T40 only have their inputs/ upload, which
// the bucket lifecycle deletes after 7 days, and those read as expired. Links are signed for 5 minutes and only ever
// point at R2: no image bytes pass through the function (AGENTS §6).

export const VIEW_LINK_SECONDS = 300
export const INPUT_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

// deleted: the user deleted the work (T41); its files are gone, so nothing is signed.
// slotCount: images a slot template's work was made from (§5.1e); v1 shows only the first
// (admin_view_work returns one key), and the dialog says so. 0 for every other work.
// userInput: what the user typed and chose (view-work-input.ts). sourceWork: for an edit, a signed
// link to the work it started from, when that is still there.
// mark: how the user's copies are marked (storage/rules workMarkFor), null for a clean work.
// served: the user's marked copy, signed; null for a clean work (the user gets `output` itself) or
// when the copy could not be made (the dialog then says so and shows the original only).
export type WorkLinks = {
  output: string | null
  mark: WorkMark | null
  served: string | null
  input: string | null
  inputExpired: boolean
  deleted: boolean
  slotCount: number
  userInput: WorkUserInput
  sourceWork: string | null
}

// A set-returning function: PostgREST answers with its one row in an array.
const viewSchema = z
  .array(
    z.object({
      user_id: z.uuid(),
      status: z.enum(['running', 'succeeded', 'failed']),
      output_key: z.string().nullable(),
      input_key: z.string().nullable(),
      created_at: z.string(),
      deleted_at: z.string().nullable(),
    }),
  )
  .length(1)
  .transform((rows) => rows[0]!)

type Deps = { db: SupabaseClient; store: ObjectStore; now?: Date }

const isKeptCopy = (key: string) => key.startsWith('outputs/')

async function inputLink(store: ObjectStore, key: string | null, createdAt: string, now: Date) {
  if (!key) return { input: null, inputExpired: false }
  // The lifecycle rule may run a little late or early; past 7 days an inputs/ upload is gone by
  // policy, and otherwise a HEAD tells a deleted object from a live one.
  const pastLifecycle = !isKeptCopy(key) && now.getTime() - Date.parse(createdAt) >= INPUT_LIFETIME_MS
  if (pastLifecycle || !(await store.head(key))) {
    return { input: null, inputExpired: true }
  }
  return { input: await store.presignGet(key, { expiresInSeconds: VIEW_LINK_SECONDS }), inputExpired: false }
}

// After the audited read: the fields that decide the mark (storage/rules MarkedWork).
const markSchema = z.object({ credit_pool: z.enum(['free', 'paid']).nullable(), org_id: z.uuid().nullable(), unlocked_at: z.string().nullable() })
async function readMark(db: SupabaseClient, jobId: string): Promise<WorkMark | null> {
  const { data, error } = await db.from('generation_jobs').select('credit_pool, org_id, unlocked_at').eq('id', jobId).maybeSingle()
  if (error || !data) throw new AppError('NOT_FOUND', 'Not found')
  const row = markSchema.parse(data)
  return workMarkFor({ creditPool: row.credit_pool, orgId: row.org_id, unlockedAt: row.unlocked_at })
}

// The marked copy the user gets, made on first use and reused. A failure leaves the view working
// with the original only.
async function servedLink(store: ObjectStore, work: { id: string; userId: string; outputKey: string; mark: WorkMark }): Promise<string | null> {
  try {
    return await store.presignGet(await protectedWorkCopy(store, work), { expiresInSeconds: VIEW_LINK_SECONDS })
  } catch (error) {
    logger.error('admin view: marked copy failed', { jobId: work.id, error })
    return null
  }
}

// After the audited read: only the filled slots' names leave the row, never their keys.
async function countSlots(db: SupabaseClient, jobId: string): Promise<number> {
  const { data, error } = await db.from('generation_jobs').select('slots:inputs->input_slots').eq('id', jobId).maybeSingle()
  if (error || !data) return 0
  return storedSlotOrder((data as { slots: unknown }).slots).length
}

export async function viewWork({ db, store, now = new Date() }: Deps, jobId: unknown): Promise<WorkLinks> {
  const id = z.uuid().safeParse(jobId)
  if (!id.success) throw new AppError('INVALID_INPUT', '任务 id 不对。')
  const job = await callRpc(db, 'admin_view_work', { p_job_id: id.data }, viewSchema)
  // The view is still logged by admin_view_work; a deleted work only says so.
  if (job.deleted_at) return { output: null, mark: null, served: null, input: null, inputExpired: false, deleted: true, slotCount: 0, userInput: EMPTY_USER_INPUT, sourceWork: null }
  const outputKey = job.status === 'succeeded' ? job.output_key : null
  const [output, mark, input, slotCount, typed] = await Promise.all([
    outputKey ? store.presignGet(outputKey, { expiresInSeconds: VIEW_LINK_SECONDS }) : null,
    readMark(db, id.data),
    inputLink(store, job.input_key, job.created_at, now),
    countSlots(db, id.data),
    readUserInput(db, id.data),
  ])
  const [served, sourceWork] = await Promise.all([
    outputKey && mark ? servedLink(store, { id: id.data, userId: job.user_id, outputKey, mark }) : null,
    sourceWorkLink(db, store, job.user_id, typed.parentJobId, VIEW_LINK_SECONDS),
  ])
  return { output, mark, served, ...input, deleted: false, slotCount, userInput: typed.input, sourceWork }
}
