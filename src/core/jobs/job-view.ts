import type { CreditPool } from '../billing/pools'
import { workMarkFor, type WorkMark } from '../storage/rules'
import { isCutOut } from './job-cut-out'
import type { Job, JobStatus, JobVisibility } from './job-schema'

// What the browser sees of a job. Never image bytes (AGENTS §6): the result is fetched from
// the download route, which applies the watermark rule.
export type JobView = {
  batch_id?: string
  id: string
  status: JobStatus
  // 'free' works are watermarked and stay public; 'paid' works are clean and may be private.
  credit_pool: CreditPool
  // How its copies are marked (storage/rules workMarkFor): 'corner', 'sample' or null (clean).
  mark?: WorkMark | null
  visibility: JobVisibility
  template_id: string
  credits_cost: number
  error_code: string | null
  file_url: string | null
  // A cut-out (transparent background): downloads offer 白底 / 透明底. null when unknown.
  transparent?: boolean | null
  created_at: string
  finished_at: string | null
  // A running job held while its image is looked up (recovery D), until then: the browser keeps
  // showing it but does not count it against its concurrency (it makes no provider call).
  recovery_until?: string
}

export const fileUrlFor = (jobId: string) => `/api/files/${jobId}`

// The small copy lists show instead of the full file (job-thumb.ts); same owner-only rule.
export const thumbUrlFor = (jobId: string) => `/api/files/${jobId}/thumb`
// The smaller copy Photos' grid shows (work-thumb.ts WORK_TILE_PX); same route, same rule.
export const tileUrlFor = (jobId: string) => `/api/files/${jobId}/thumb?size=tile`

export function toJobView(job: Job): JobView {
  return {
    id: job.id,
    ...(job.batchId ? { batch_id: job.batchId } : {}),
    status: job.status,
    credit_pool: job.creditPool,
    mark: workMarkFor(job),
    visibility: job.visibility,
    template_id: job.templateId,
    credits_cost: job.creditsCost,
    error_code: job.errorCode,
    file_url: job.status === 'succeeded' ? fileUrlFor(job.id) : null,
    transparent: isCutOut(job),
    created_at: job.createdAt.toISOString(),
    finished_at: job.finishedAt?.toISOString() ?? null,
    ...(job.status === 'running' && job.recoveryUntil ? { recovery_until: job.recoveryUntil.toISOString() } : {}),
  }
}
