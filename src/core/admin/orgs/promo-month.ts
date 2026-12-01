import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'

// This month's channel partner grant sheet of one org (partner_promo_grants, migration 1840), for the
// 概览 cards. One row at most: unique (org_id, period).

const sheetSchema = z.object({ total: z.coerce.number(), status: z.string(), voided_at: z.string().nullable() })
export type OrgPromoMonth = { period: string; total: number; status: string; voided: boolean } | { period: string; total: null }

/** The current UTC month, `YYYY-MM`: the period the 1st-of-month run writes (as the affiliate tab). */
export const promoPeriod = (now: Date) => now.toISOString().slice(0, 7)

export async function loadOrgPromoMonth(db: SupabaseClient, orgId: string, now: Date): Promise<OrgPromoMonth> {
  const period = promoPeriod(now)
  const answer = await db.from('partner_promo_grants').select('total,status,voided_at').eq('org_id', orgId).eq('period', period).maybeSingle()
  if (answer.error) throw new AppError('INTERNAL', 'org admin read failed: promo month', { cause: new Error(answer.error.message) })
  if (!answer.data) return { period, total: null }
  const row = sheetSchema.parse(answer.data)
  return { period, total: row.total, status: row.status, voided: row.voided_at !== null }
}
