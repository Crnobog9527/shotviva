import { z } from 'zod'

import { jobRef, modelFromTag } from '@/core/jobs'

import { attemptLine, parseAttempts, reasonLabel } from './attempts'
import { compensationColumn, compensationSchema, type JobCompensation } from './compensation'
import { receiptDetail } from './receipt-detail'
import { TOGGLE_COLUMNS, toggleColumnsSchema, toJobToggles, type JobToggle } from './job-toggles-row'

// One generation job as the admin lists read it (出图记录 and the user detail's history). Only list
// columns are read: inputs is a jsonb, so just its resolution key and toggles are selected.
// provider_usage (T33) is at most four integers, read only to tell 「无法计算」 (usage, no price)
// from a pre-T33 job (neither). The compensation is the job's job_compensations row (2047).

const BASE_COLUMNS =
  `id, created_at, finished_at, user_id, template_id, status, source, provider, credit_pool, credits_cost, error_code, org_id, resolution:inputs->>resolution, cost_usd, provider_usage, provider_attempts, recovery_until, deleted_at, ${TOGGLE_COLUMNS}`

// inner: only compensated jobs (the 已补偿 filter); otherwise every job with its row or null.
export const jobColumns = (inner = false) => `${BASE_COLUMNS}, ${compensationColumn(inner)}`

export const jobRowSchema = z.object({
  id: z.uuid(),
  created_at: z.string(),
  finished_at: z.string().nullable(),
  user_id: z.uuid(),
  template_id: z.string(),
  status: z.enum(['running', 'succeeded', 'failed']),
  source: z.enum(['web', 'graylum']),
  provider: z.string().nullable(),
  credit_pool: z.enum(['free', 'paid']),
  credits_cost: z.number(),
  error_code: z.string().nullable(),
  org_id: z.uuid().nullable(),
  resolution: z.string().nullable(),
  cost_usd: z.coerce.number().nullable(),
  provider_usage: z.record(z.string(), z.unknown()).nullable(),
  // Absent before 2068; validated by parseAttempts, never trusted as is.
  provider_attempts: z.unknown().optional(),
  // Held for Ark log recovery (2072): until when; absent before it.
  recovery_until: z.string().nullable().optional(),
  // Absent before T41's migration.
  deleted_at: z.string().nullable().optional(),
  compensation: compensationSchema,
  ...toggleColumnsSchema,
})

export type AdminJob = {
  id: string
  // Reference number (T78): the first 8 characters of the id, longer when another job shares them.
  ref: string
  createdAt: string
  durationMs: number | null
  userId: string
  templateId: string
  status: 'running' | 'succeeded' | 'failed'
  source: 'web' | 'graylum'
  model: string
  resolution: string
  creditPool: 'free' | 'paid'
  creditsCost: number
  errorCode: string | null
  // From provider_attempts (2068): the last attempt's reason in plain words, and one line per
  // attempt (status, timings, bytes, request id). null / [] for older jobs.
  failureReason: string | null
  attemptLines: string[]
  // 企业作品 (1941): org_id set, which an edit of an org work inherits whoever paid (1970).
  orgWork: boolean
  // The org's credits paid for it (its reserve drew on the org): never compensated to the member.
  // Filled by the repository from the draws; false until then.
  orgPaid: boolean
  costUsd: number | null
  receiptDetail?: string
  hasUsage: boolean
  // The user deleted this work (T41): the row stays for the ledger and costs, the files are gone.
  deletedByUser: boolean
  // Template toggles as chosen (T89), each with when the user accepted its confirm dialog.
  toggles: JobToggle[]
  compensation: JobCompensation | null
}

function attemptFields(row: z.infer<typeof jobRowSchema>): Pick<AdminJob, 'failureReason' | 'attemptLines'> {
  const attempts = parseAttempts(row.provider_attempts)
  const last = attempts?.at(-1)
  return {
    failureReason: row.status === 'failed' && last && last.reason !== 'ok' ? reasonLabel(last) : null,
    attemptLines: [...recoveryLine(row), ...(attempts?.map(attemptLine) ?? [])],
  }
}

// A job held for recovery (seedream recovery D): waiting, recovered, or refunded when nothing came.
function recoveryLine(row: z.infer<typeof jobRowSchema>): string[] {
  if (!row.recovery_until) return []
  if (row.status === 'succeeded') return ['已从火山调用日志补回图片（按日志计费）']
  if (row.status === 'failed') return ['补图未找到，已退款']
  const until = new Date(row.recovery_until).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false })
  return [`等待补图（至北京时间 ${until}，未找到则退款）`]
}

export function toJob(row: z.infer<typeof jobRowSchema>): AdminJob {
  return {
    id: row.id,
    ref: jobRef(row.id),
    createdAt: row.created_at,
    durationMs: row.finished_at ? Date.parse(row.finished_at) - Date.parse(row.created_at) : null,
    userId: row.user_id,
    templateId: row.template_id,
    status: row.status,
    source: row.source,
    model: modelFromTag(row.provider) ?? row.provider ?? '—',
    // Pre-T16 jobs carry no resolution and were all 1K.
    resolution: row.resolution ?? '1k',
    creditPool: row.credit_pool,
    creditsCost: row.credits_cost,
    errorCode: row.error_code,
    ...attemptFields(row),
    orgWork: row.org_id !== null,
    orgPaid: false,
    costUsd: row.cost_usd,
    receiptDetail: receiptDetail(row.provider_usage, row.cost_usd),
    hasUsage: row.provider_usage !== null,
    deletedByUser: Boolean(row.deleted_at),
    toggles: toJobToggles(row),
    compensation: row.compensation
      ? { credits: row.compensation.credits, pool: row.compensation.pool, at: row.compensation.created_at, adminId: row.compensation.admin_id, admin: null }
      : null,
  }
}
