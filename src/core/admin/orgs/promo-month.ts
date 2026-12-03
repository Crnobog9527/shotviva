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

const sheetsSchema = z.array(z.object({ period: z.string(), total: z.coerce.number(), status: z.string(), voided_at: z.string().nullable(), decided_at: z.string().nullable() }))
export type OrgPromoSheet = { period: string; total: number; status: string; voided: boolean; decidedAt: string | null }
export const PROMO_SHEETS_SHOWN = 12

/**
 * This org's latest monthly grant sheets, newest month first, read-only for the 积分 tab (they are
 * confirmed or rejected under 企业客户 › 月度发放单). One row a month (unique org_id, period).
 */
export async function loadOrgPromoSheets(db: SupabaseClient, orgId: string): Promise<OrgPromoSheet[]> {
  const answer = await db.from('partner_promo_grants').select('period,total,status,voided_at,decided_at').eq('org_id', orgId)
    .order('period', { ascending: false }).limit(PROMO_SHEETS_SHOWN)
  if (answer.error) throw new AppError('INTERNAL', 'org admin read failed: promo sheets', { cause: new Error(answer.error.message) })
  return sheetsSchema.parse(answer.data).map((r) => ({ period: r.period, total: r.total, status: r.status, voided: r.voided_at !== null, decidedAt: r.decided_at }))
}

/**
 * Whether the org is a channel partner (orgs.promo_partner, migration 1840/1842), for the 设置
 * tab's overview. Read on its own so the org row the forms receive stays as it is; the switch is
 * flipped under 企业客户 › 月度发放单 (admin_partner_promo_set).
 */
export async function loadOrgPromoPartner(db: SupabaseClient, orgId: string): Promise<boolean> {
  const answer = await db.from('orgs').select('promo_partner').eq('id', orgId).maybeSingle()
  if (answer.error) throw new AppError('INTERNAL', 'org admin read failed: promo partner', { cause: new Error(answer.error.message) })
  return z.object({ promo_partner: z.boolean() }).nullable().parse(answer.data)?.promo_partner ?? false
}
