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

const heldSchema = z.array(z.object({ held_credits: z.coerce.number(), held_promo_credits: z.coerce.number() }))
export type OrgHeld = { paid: number; promo: number }
const SLICE = 1000

/**
 * What every active member still holds of each kind, for the 概览 pool cards. Read on its own
 * (org_members_org_active_idx) rather than from the 成员 list, which stops at 100 members; two
 * integers a row, in 1,000-row slices because PostgREST returns at most that many a request.
 */
export async function loadOrgHeld(db: SupabaseClient, orgId: string): Promise<OrgHeld> {
  const held = { paid: 0, promo: 0 }
  for (let from = 0; ; from += SLICE) {
    const answer = await db.from('org_members').select('held_credits,held_promo_credits').eq('org_id', orgId).eq('status', 'active')
      .order('joined_at').order('user_id').range(from, from + SLICE - 1)
    if (answer.error) throw new AppError('INTERNAL', 'org admin read failed: held credits', { cause: new Error(answer.error.message) })
    const rows = heldSchema.parse(answer.data)
    for (const r of rows) {
      held.paid += r.held_credits
      held.promo += r.held_promo_credits
    }
    if (rows.length < SLICE) return held
  }
}
