import 'server-only'
import { cache } from 'react'
import { z } from 'zod'
import { createAdminSupabase } from '@/core/auth'
import { logger } from '@/core/logger'
import { AppError } from '@/core/errors'
import { afterCursor, decodeCursor, PAGE_SIZE, toPage, type Page } from '@/core/admin/cursor'
import {
  accountSchema,
  commissionSchema,
  settingsSchema,
  summarySchema,
  referralSchema,
  changeSchema,
  payoutSchema,
  memberSchema,
  partnerFeesSchema,
  type Commission,
} from './models'
import {
  feeLineColumns,
  feeLineSchema,
  groupOrderFees,
  orderPaymentSchema,
  paymentColumns,
  type OrderFees,
} from './order-fees'

function parse<T>(schema: z.ZodType<T>, response: { data: unknown; error: unknown }): T {
  if (response.error) throw new AppError('INTERNAL', 'Could not read affiliate records')
  return schema.parse(response.data)
}

export async function readAccount(user: string) {
  const result = await createAdminSupabase()
    .from('affiliates')
    .select(
      'slug,status,team_enabled,reject_reason,reapply_allowed,payout_method,payout_details,us_person,terms_version,terms_accepted_at,org_id',
    )
    .eq('user_id', user)
    .maybeSingle()
  return parse(accountSchema.nullable(), result)
}

// Org owners and members never use the personal program (§6.5): they see the enterprise view.
export async function isOrgMember(user: string) {
  const result = await createAdminSupabase()
    .from('org_members')
    .select('org_id')
    .eq('user_id', user)
    .eq('status', 'active')
    .maybeSingle()
  return parse(z.object({ org_id: z.uuid() }).nullable(), result) !== null
}

// The name of the org an enterprise affiliate account belongs to, for the enterprise area's header.
export async function readOrgName(orgId: string) {
  const result = await createAdminSupabase().from('orgs').select('name').eq('id', orgId).maybeSingle()
  return parse(z.object({ name: z.string() }).nullable(), result)?.name ?? null
}

// One read per request: the dashboard's terms check and its views all ask for it, and the enterprise
// page starts it before it knows who is signed in (React cache; a plain call outside a render).
export const readSettings = cache(async () => {
  const result = await createAdminSupabase()
    .from('affiliate_settings')
    .select('hold_days,payout_min_usd,org_payout_min_usd,settlement_day,apply_min_level,terms_version')
    .single()
  return parse(settingsSchema, result)
})

const enrollmentSettings = settingsSchema.pick({ apply_min_level: true, terms_version: true })

// Read the live switch and the application settings together; a closed or unavailable program has no entry.
export async function readOpenEnrollmentSettings() {
  try {
    const { data, error } = await createAdminSupabase().from('affiliate_settings')
      .select('apply_min_level,terms_version').eq('singleton', true).eq('enabled', true).maybeSingle()
    if (!error) return enrollmentSettings.nullable().parse(data)
    logger.warn('affiliate enrollment settings unavailable', { code: error.code })
  } catch {
    logger.warn('affiliate enrollment settings unavailable')
  }
  return null
}

export async function canApply(user: string) {
  return parse(z.boolean(), await createAdminSupabase().rpc('affiliate_can_apply', { p_user: user }))
}

// Cached per request so the enterprise page can start the overview's reads as soon as it knows the
// account, alongside the org name and the settings, instead of after them.
export const readSummary = cache(async (user: string) => {
  return parse(summarySchema, await createAdminSupabase().rpc('affiliate_partner_summary', { p_user: user }))
})

export const readFees = cache(async (user: string) => {
  return parse(partnerFeesSchema, await createAdminSupabase().rpc('affiliate_partner_fees', { p_user: user }))
})

export async function readCommissions(user: string, cursor?: string | null, teamOnly = false) {
  let q = createAdminSupabase()
    .from('affiliate_commissions')
    .select('id,created_at,payment_id,product_id,base_usd,fee_cents,net_base_usd,rate_bp,amount,status,confirm_after,paused_hold')
    .eq('affiliate_user_id', user)
  if (teamOnly) q = q.eq('level', 2)
  const after = decodeCursor(cursor)
  if (after) q = q.or(afterCursor(after))
  const result = await q
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(PAGE_SIZE + 1)
  return toPage(parse(commissionSchema.array(), result), (row) => row)
}

// Fee lines of the payments behind a page of this partner's own commissions. The payment ids come
// from rows already filtered by affiliate_user_id; nothing else is looked up, and no buyer data is read.
export async function readOrderFees(rows: Commission[]) {
  const ids = [...new Set(rows.map((row) => row.payment_id))]
  if (!ids.length) return new Map<string, OrderFees>()
  const db = createAdminSupabase()
  const [payments, lines] = await Promise.all([
    db.from('payments').select(paymentColumns).in('id', ids),
    db.from('payment_fee_lines').select(feeLineColumns).in('payment_id', ids).limit(2000),
  ])
  return groupOrderFees(parse(orderPaymentSchema.array(), payments), parse(feeLineSchema.array(), lines))
}

export async function readChanges(user: string, id: string, cursor?: string) {
  let q = createAdminSupabase()
    .from('affiliate_commission_changes')
    .select(
      'id,at,old_amount,new_amount,old_status,new_status,reason,affiliate_commissions!inner(affiliate_user_id)',
    )
    .eq('commission_id', id)
    .eq('affiliate_commissions.affiliate_user_id', user)
  const after = decodeCursor(cursor)
  if (after) q = q.or(afterCursor(after).replaceAll('created_at.', 'at.'))
  const result = await q
    .order('at', { ascending: false })
    .order('id', { ascending: false })
    .limit(PAGE_SIZE + 1)
  return toPage(
    parse(changeSchema.array(), result).map((row) => ({ ...row, created_at: row.at })),
    (row) => row,
  )
}

export async function readPayouts(user: string, cursor?: string) {
  let q = createAdminSupabase()
    .from('affiliate_payouts')
    .select('id,created_at,period,amount,paid_amount,status,paid_at,fees:affiliate_payout_fees')
    .eq('affiliate_user_id', user)
  const after = decodeCursor(cursor)
  if (after) q = q.or(afterCursor(after))
  const result = await q
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(PAGE_SIZE + 1)
  return toPage(parse(payoutSchema.array(), result), (row) => row)
}

export async function readMembers(user: string, cursor?: string) {
  let q = createAdminSupabase().from('affiliates').select('slug,created_at,status').eq('parent_user_id', user)
  const after = decodeCursor(cursor)
  if (after) q = q.or(afterCursor(after, 'slug'))
  const result = await q
    .order('created_at', { ascending: false })
    .order('slug', { ascending: false })
    .limit(PAGE_SIZE + 1)
  return toPage(
    parse(memberSchema.array(), result).map((row) => ({ ...row, id: row.slug })),
    (row) => row,
  )
}

type Referral = { mask: string; date: string; count: number; amount: number }
export async function readReferrals(user: string, cursor?: string): Promise<Page<Referral>> {
  const after = decodeCursor(cursor)
  const result = await createAdminSupabase().rpc('affiliate_partner_referrals', {
    p_user: user,
    p_before_at: after?.c ?? null,
    p_before_id: after?.i ?? null,
  })
  const rows = parse(referralSchema.array(), result).map((row) => ({
    ...row,
    id: row.masked_hash,
    created_at: row.referred_at,
  }))
  return toPage(rows, (row) => ({
    mask: row.masked_hash.slice(0, 6),
    date: row.referred_at,
    count: row.payment_count,
    amount: row.commission_amount,
  }))
}
