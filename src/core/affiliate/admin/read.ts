import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { AppError } from '@/core/errors'
import { decodeCursor, PAGE_SIZE, toPage } from '@/core/admin/cursor'
import { feeQuote } from '../fees'
import { endExclusive, type Filters } from './query'

export function checked<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new AppError('INTERNAL', 'Affiliate admin read failed', { cause: new Error(result.error.message) })
  return result.data
}
const id = z.union([z.number().int().positive(), z.string().min(1)]).transform(String)
export const rateRow = z.object({ product_kind: z.string(), l1_bp: z.number().nullable(), l2_bp: z.number().nullable() })
const common = { id, created_at: z.string() }
export const memberDetail = z.object({
  user_id: z.uuid(), slug: z.string(), status: z.string(), created_at: z.string(),
  team_enabled: z.boolean(),
  parent_user_id: z.uuid().nullable(),
  country: z.string().nullable(),
  payout_method: z.string().nullable(),
  payout_details: z.string().nullable(),
  us_person: z.boolean().nullable(),
  application: z.record(z.string(), z.unknown()).nullable(),
  reject_reason: z.string().nullable(),
  reapply_allowed: z.boolean(),
  terms_version: z.string().nullable(),
  terms_accepted_at: z.string().nullable(),
})
export const commission = z.object({
  ...common,
  payment_id: id,
  affiliate_user_id: z.uuid(),
  level: z.number(),
  rate_bp: z.number(),
  amount: z.number(),
  status: z.string(),
  base_usd: z.number(),
  flags: z.array(z.string()),
  released_by: z.uuid().nullable(),
  confirm_after: z.string(),
  product_id: z.string(),
  fee_cents: z.number().nullable().default(null),
  net_base_usd: z.number().nullable().default(null),
  paused_hold: z.boolean().default(false),
})
const snapshot = z.record(z.string(), z.unknown())
const payout = z.object({
  ...common,
  affiliate_user_id: z.uuid(),
  period: z.string(),
  amount: z.number(),
  status: z.string(),
  legacy_review_required: z.boolean(),
  payable: z.number().int().safe().nonnegative().nullable(),
  paid_amount: z.number().int().safe().nonnegative().nullable(),
  fees: feeQuote.nullable(),
  payout_snapshot: snapshot,
  paid_at: z.string().nullable(),
  paid_reference: z.string().nullable(),
  note: z.string().nullable(),
  paid_method: z.string().nullable(),
  // Enterprise statements (org account) are marked paid with the CNY rate and amount (§6.5).
  account: z.object({ org_id: z.uuid().nullable(), org: z.object({ name: z.string() }).nullable().optional() }).nullable(),
  paid_fx_cny_per_usd: z.number().nullable(),
  paid_amount_cny_fen: z.number().int().safe().nullable(),
  owner: z.object({ risks: z.array(z.object({ id, flags: z.array(z.string()) })) }).optional(),
})
export type Commission = z.infer<typeof commission>
export type Payout = z.infer<typeof payout>
export type Member = z.infer<typeof memberDetail>

// Timestamp and tie-breaker column names are constants at each call. decodeCursor validates both values.
export function pageQuery(db: SupabaseClient, table: string, cols: string, cursor?: string, key = 'id', time = 'created_at') {
  let query = db
    .from(table)
    .select(cols)
    .order(time, { ascending: false })
    .order(key, { ascending: false })
    .limit(PAGE_SIZE + 1)
  const after = decodeCursor(cursor)
  if (after) query = query.or(`${time}.lt."${after.c}",and(${time}.eq."${after.c}",${key}.lt.${after.i})`)
  return query
}
function withFilters(q: ReturnType<typeof pageQuery>, f: Filters) {
  if (f.affiliate) q = q.eq('affiliate_user_id', f.affiliate)
  if (f.from) q = q.gte('created_at', f.from + 'T00:00:00Z')
  if (f.until) q = q.lt('created_at', endExclusive(f.until))
  if (f.status) q = q.eq('status', f.status)
  return q
}
export const commissionColumns = 'id,created_at,payment_id,affiliate_user_id,level,rate_bp,amount,status,base_usd,flags,released_by,confirm_after,product_id,fee_cents,net_base_usd,paused_hold'
export async function commissions(db: SupabaseClient, f: Filters) {
  let q = withFilters(pageQuery(db, 'affiliate_commissions', commissionColumns, f.cursor), f)
  if (f.flag === 'yes') q = q.neq('flags', '{}')
  if (f.flag === 'no') q = q.eq('flags', '{}')
  if (f.flag === 'paused') q = q.eq('paused_hold', true)
  return toPage(commission.array().parse(checked(await q)), (r) => r)
}
// Whose statements a list holds (Owner 2026-12-03): an account is an enterprise one when
// affiliates.org_id is set. The split is made by the database, on the embedded account: an inner
// join to the statement's affiliates row, kept when its org_id is set ('org') or null
// ('personal'). Every statement has exactly one account (not-null foreign key), so the two lists
// are complements and the keyset cursor and the CSV export page through the same partition. On
// the enterprise list f.q narrows by part of the org's name, also in the database.
function accountEmbed(f: Filters): string {
  if (!f.scope) return 'account:affiliates(org_id,org:orgs(name))'
  return f.scope === 'org' && f.q?.trim() ? 'account:affiliates!inner(org_id,org:orgs!inner(name))' : 'account:affiliates!inner(org_id,org:orgs(name))'
}
function scoped<Q extends ReturnType<typeof pageQuery>>(q: Q, f: Filters): Q {
  if (f.scope === 'personal') return q.is('account.org_id', null) as Q
  if (f.scope !== 'org') return q
  const part = f.q?.trim()
  const orgs = q.not('account.org_id', 'is', null) as Q
  return part ? (orgs.ilike('account.org.name', '%' + part.replace(/[\\%_]/g, (c) => '\\' + c) + '%') as Q) : orgs
}
export async function payouts(db: SupabaseClient, f: Filters, includeFlags = false) {
  const cols = 'id,created_at,affiliate_user_id,period,amount,legacy_review_required,payable:affiliate_payout_payable,fees:affiliate_payout_fees,paid_amount,status,payout_snapshot,paid_at,paid_reference,note'
  const fields = cols + ',paid_method,paid_fx_cny_per_usd,paid_amount_cny_fen,' + accountEmbed(f) + (includeFlags ? ',owner:affiliates(risks:affiliate_commissions(id,flags))' : '')
  let q = scoped(withFilters(pageQuery(db, 'affiliate_payouts', fields, f.cursor), f), f)
  if (includeFlags)
    q = q
      .neq('owner.risks.flags', '{}')
      .order('id', { referencedTable: 'owner.risks', ascending: false })
      .limit(5, { referencedTable: 'owner.risks' })
  if (f.period) q = q.eq('period', f.period)
  return toPage(payout.array().parse(checked(await q)), (r) => r)
}
// Statements approved and waiting for the money to be sent, counted the way the two lists split
// them, so a number on the home page or beside a list matches what its link opens.
export async function duePayoutCount(db: SupabaseClient, scope: 'org' | 'personal'): Promise<number> {
  const base = db.from('affiliate_payouts').select('id,account:affiliates!inner(org_id)', { count: 'exact' }).eq('status', 'due').limit(1)
  const { count, error } = await (scope === 'org' ? base.not('account.org_id', 'is', null) : base.is('account.org_id', null))
  if (error) throw new AppError('INTERNAL', 'Affiliate admin read failed', { cause: new Error(error.message) })
  return count ?? 0
}
export async function errors(db: SupabaseClient, f: Filters) {
  const q = pageQuery(db, 'affiliate_recompute_errors', 'id,at,payment_id,error', f.cursor, 'id', 'at').is('resolved_at', null)
  const rows = z.array(z.object({ id, at: z.string(), payment_id: id, error: z.string() })).parse(checked(await q))
  return toPage(
    rows.map((r) => ({ ...r, created_at: r.at })),
    (r) => r,
  )
}
export async function referred(db: SupabaseClient, userId: string, cursor?: string) {
  const q = pageQuery(db, 'profiles', 'id,referred_at,referred_source', cursor, 'id', 'referred_at').eq('referred_by', userId)
  const rows = z.array(z.object({ id: z.uuid(), referred_at: z.string(), referred_source: z.string() })).parse(checked(await q))
  return toPage(
    rows.map((r) => ({ ...r, created_at: r.referred_at })),
    (r) => r,
  )
}
export async function adjustments(db: SupabaseClient, userId: string, cursor?: string) {
  const cols = 'id,created_at,amount,reason'
  const q = pageQuery(db, 'affiliate_adjustments', cols, cursor).eq('affiliate_user_id', userId)
  return toPage(z.array(z.object({ ...common, amount: z.number(), reason: z.string() })).parse(checked(await q)), (r) => r)
}
