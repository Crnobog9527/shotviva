import { z } from 'zod'

import { CREDIT_POOLS, type CreditPool } from '../billing/pools'

// Mirrors public.generation_jobs (supabase/migrations/0022_generation_jobs.sql, 0140_credit_pools.sql).
export const JOB_MODULES = ['image', 'video'] as const
export const JOB_SOURCES = ['web', 'graylum'] as const
export const JOB_STATUSES = ['running', 'succeeded', 'failed'] as const
export const JOB_VISIBILITIES = ['public', 'private'] as const

export type JobModule = (typeof JOB_MODULES)[number]
export type JobSource = (typeof JOB_SOURCES)[number]
export type JobStatus = (typeof JOB_STATUSES)[number]
export type JobVisibility = (typeof JOB_VISIBILITIES)[number]

export type Job = {
  id: string
  batchId?: string | null
  userId: string
  module: JobModule
  templateId: string
  // The work this one was edited from (ARCHITECTURE §5.2); null for a template generation.
  parentJobId: string | null
  inputs: Record<string, unknown>
  provider: string | null
  source: JobSource
  idempotencyKey: string | null
  status: JobStatus
  // Pool the job was charged from; decides watermark and whether it may be private.
  creditPool: CreditPool
  // The org whose credits paid (企业作品, 1941); with the free pool it makes a promotion sample
  // (storage/rules workMarkFor). Required, so no path can drop it and serve a sample as a corner copy.
  orgId: string | null
  // When the owner unlocked this free work (2044): served clean from then on (storage/rules workMarkFor).
  unlockedAt: Date | null
  visibility: JobVisibility
  // From a gallery-excluded category, or an edit of such a work (migration 1320): always private,
  // whichever pool paid. Decided when the job was reserved.
  galleryExcluded?: boolean
  creditsCost: number
  outputKey: string | null
  errorCode: string | null
  createdAt: Date
  finishedAt: Date | null
  // When the owner deleted the work (T41); user-facing reads never return such a row.
  deletedAt: Date | null
  // Seedream recovery D: a running job held while its image is looked up, until then (2072).
  recoveryUntil?: Date | null
}

export const JOB_COLUMNS = 'id,user_id,module,template_id,parent_job_id,inputs,provider,source,idempotency_key,' +
  'status,credit_pool,org_id,unlocked_at,visibility,gallery_excluded,credits_cost,output_key,error_code,created_at,finished_at,deleted_at,recovery_until'

const toDate = (value: string | null): Date | null => (value === null ? null : new Date(value))

// The database retains the audit trail. Even serializing a parsed Job (including an RPC
// result) must never send private template object keys to a browser or partner.
function displayInputs(raw: Job['inputs']): Job['inputs'] {
  const inputs = { ...raw }
  delete inputs.style_ref_keys
  return inputs
}

export const jobRowSchema = z
  .object({
    id: z.string(),
    user_id: z.string(),
    batch_id: z.uuid().nullish(),
    module: z.enum(JOB_MODULES),
    template_id: z.string(),
    // Absent on rows read before T30's migration; set null when the parent is deleted.
    parent_job_id: z.string().nullable().optional(),
    inputs: z.record(z.string(), z.unknown()),
    provider: z.string().nullable(),
    source: z.enum(JOB_SOURCES),
    idempotency_key: z.string().nullable(),
    status: z.enum(JOB_STATUSES),
    credit_pool: z.enum(CREDIT_POOLS),
    // Absent on rows read before migration 1941.
    org_id: z.string().nullable().optional(),
    // Absent on rows read before migration 2044.
    unlocked_at: z.string().nullable().optional(),
    visibility: z.enum(JOB_VISIBILITIES),
    // Absent on rows read before migration 1320.
    gallery_excluded: z.boolean().optional(),
    credits_cost: z.number().int().positive(),
    output_key: z.string().nullable(),
    error_code: z.string().nullable(),
    created_at: z.string(),
    finished_at: z.string().nullable(),
    // Absent on rows read before T41's migration.
    deleted_at: z.string().nullable().optional(),
    // Absent on rows read before migration 2072.
    recovery_until: z.string().nullable().optional(),
  })
  .transform(
    (row): Job => ({
      id: row.id,
      batchId: row.batch_id ?? z.uuid().nullable().catch(null).parse(row.inputs.batch_id),
      userId: row.user_id,
      module: row.module,
      templateId: row.template_id,
      parentJobId: row.parent_job_id ?? null,
      inputs: displayInputs(row.inputs),
      provider: row.provider,
      source: row.source,
      idempotencyKey: row.idempotency_key,
      status: row.status,
      creditPool: row.credit_pool,
      orgId: row.org_id ?? null,
      unlockedAt: toDate(row.unlocked_at ?? null),
      visibility: row.visibility,
      galleryExcluded: row.gallery_excluded ?? false,
      creditsCost: row.credits_cost,
      outputKey: row.output_key,
      errorCode: row.error_code,
      createdAt: new Date(row.created_at),
      finishedAt: toDate(row.finished_at),
      deletedAt: toDate(row.deleted_at ?? null),
      recoveryUntil: toDate(row.recovery_until ?? null),
    }),
  )
