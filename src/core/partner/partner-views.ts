import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '../errors'
import type { Job } from '../jobs'
import { protectedWorkCopy, type ObjectStore } from '../storage'
import { workMarkFor } from '../storage/rules'
import type { Resolution, Template } from '../templates'
import type { JobResponse, PartnerTemplate } from './partner-types'

// Partner image URLs are signed for 7 days, R2's presign maximum (ARCHITECTURE §8.3), so a
// Graylum conversation opened the next day still shows the picture.
export const PARTNER_IMAGE_URL_SECONDS = 7 * 24 * 60 * 60

// A paid work: the stored original. A free work: never the original, but its protected copy
// (storage/protected-copy.ts: the corner mark at full size, or a promotion sample), kept as long
// as the work, so it outlives the 7-day link.
export async function partnerImageUrl(store: ObjectStore, job: Pick<Job, 'id' | 'userId' | 'status' | 'outputKey' | 'creditPool' | 'unlockedAt'> & { orgId: string | null }): Promise<string | null> {
  if (job.status !== 'succeeded' || !job.outputKey) return null
  const mark = workMarkFor(job)
  if (!mark) return store.presignGet(job.outputKey, { expiresInSeconds: PARTNER_IMAGE_URL_SECONDS })
  const key = await protectedWorkCopy(store, { id: job.id, userId: job.userId, outputKey: job.outputKey, mark })
  return store.presignGet(key, { expiresInSeconds: PARTNER_IMAGE_URL_SECONDS })
}

// What the job cost the user in the end: a failed job was refunded.
export const creditsCharged = (job: Pick<Job, 'status' | 'creditsCost'>) => (job.status === 'failed' ? 0 : job.creditsCost)

export const partnerFailureCode = (errorCode: string | null) =>
  errorCode === 'CONTENT_REJECTED' ? ('content_rejected' as const) : ('generation_failed' as const)

export function toJobResponse(job: Job, imageUrl: string | null): JobResponse {
  return {
    job_id: job.id,
    status: job.status,
    template_id: job.templateId,
    image_url: imageUrl,
    credits_charged: creditsCharged(job),
    error: job.status === 'failed' ? partnerFailureCode(job.errorCode) : null,
    created_at: job.createdAt.toISOString(),
    finished_at: job.finishedAt?.toISOString() ?? null,
  }
}

// tier: the admin's partner tier (2050), the one price the contract shows.
export function toPartnerTemplate(template: Template, tier: Resolution): PartnerTemplate {
  return {
    id: template.id,
    name: template.name,
    // The English display name, as before T75: the partner contract predates category keys.
    category: template.categoryInfo.nameEn,
    category_path: template.categoryPath ?? [template.category],
    series: template.series ?? null,
    cover_before_url: template.coverBeforeUrl || null,
    cover_after_url: template.coverAfterUrl || null,
    // Partner jobs are made at the admin's partner tier, so that is the one price the contract shows.
    credits_cost: template.creditsCost[tier],
    fields: {
      // min / max only: a slot template is web-only (§5.1e), and the contract has no slots.
      images: { min: template.fields.images.min, max: template.fields.images.max },
      copy: template.fields.copy.map((field) => ({
        key: field.key,
        label: field.label,
        required: field.required,
        max_length: field.maxLength,
        // Additive (§14.6): 'short' for every field older callers know; a choice lists its values.
        type: field.type,
        ...(field.type === 'select' ? { options: field.options ?? [] } : {}),
      })),
      aspect_ratios: template.fields.aspectRatios,
    },
  }
}

export type PartnerProfile = { credits: number; freeCredits: number; paidUntil: string | null }

const profileRow = z.object({
  credits: z.number().int(),
  free_credits: z.number().int(),
  paid_until: z.string().nullable(),
})

export async function partnerProfile(db: SupabaseClient, userId: string): Promise<PartnerProfile> {
  const { data, error } = await db
    .from('profiles')
    .select('credits, free_credits, paid_until')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw new AppError('INTERNAL', `partner profile lookup failed: ${error.message}`)
  if (!data) throw new AppError('NOT_FOUND', 'Account not found')
  const row = profileRow.parse(data)
  return {
    credits: row.credits,
    freeCredits: row.free_credits,
    paidUntil: row.paid_until === null ? null : new Date(row.paid_until).toISOString(),
  }
}

// "Connected as j***@gmail.com" without handing Graylum the full address.
export function maskEmail(email: string | null | undefined): string {
  if (!email) return 'Shotviva account'
  const at = email.lastIndexOf('@')
  if (at < 1) return 'Shotviva account'
  return `${email[0]}***${email.slice(at)}`
}

export async function partnerDisplayName(db: SupabaseClient, userId: string): Promise<string> {
  const { data, error } = await db.auth.admin.getUserById(userId)
  if (error) throw new AppError('INTERNAL', `partner display name lookup failed: ${error.message}`)
  return maskEmail(data.user?.email)
}
