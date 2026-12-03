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
  account: z.object({ org_id: z.uuid().nullable() }).nullable(),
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
const orgAccount = z.object({ user_id: z.uuid(), org_id: z.uuid() })
const orgName = z.object({ id: z.uuid(), name: z.string() })
export type OrgAccount = { userId: string; orgId: string; name: string }

// The affiliate accounts that belong to an org (E2 creates one when the org's affiliate switch is
// first turned on), with the org's name; `q` narrows by part of the name. Orgs are capped at 500
// in the admin, and few of them have an account, so this is read whole.
export async function orgAccounts(db: SupabaseClient, q?: string): Promise<OrgAccount[]> {
  const accounts = z.array(orgAccount).parse(checked(await db.from('affiliates').select('user_id,org_id').not('org_id', 'is', null).limit(1000)))
  if (accounts.length === 0) return []
  let orgs = db.from('orgs').select('id,name').in('id', accounts.map((a) => a.org_id))
  const part = q?.trim()
  if (part) orgs = orgs.ilike('name', '%' + part.replace(/[\\%_]/g, (c) => '\\' + c) + '%')
  const names = new Map(z.array(orgName).parse(checked(await orgs)).map((o) => [o.id, o.name]))
  return accounts.flatMap((a) => (names.has(a.org_id) ? [{ userId: a.user_id, orgId: a.org_id, name: names.get(a.org_id) ?? '' }] : []))
}

// scope 'org': only statements of org accounts (optionally of orgs whose name matches f.q);
// 'personal': every statement but those. The account ids come from orgAccounts, already parsed
// as uuids, so they are safe inside the filter. Returns null when no row can match.
async function scopedTo(db: SupabaseClient, q: ReturnType<typeof pageQuery>, f: Filters) {
  if (!f.scope) return q
  const ids = (await orgAccounts(db, f.scope === 'org' ? f.q : undefined)).map((a) => a.userId)
  if (f.scope === 'org') return ids.length ? q.in('affiliate_user_id', ids) : null
  return ids.length ? q.not('affiliate_user_id', 'in', `(${ids.join(',')})`) : q
}
export async function payouts(db: SupabaseClient, f: Filters, includeFlags = false) {
  const cols = 'id,created_at,affiliate_user_id,period,amount,legacy_review_required,payable:affiliate_payout_payable,fees:affiliate_payout_fees,paid_amount,status,payout_snapshot,paid_at,paid_reference,note'
  const fields = cols + ',paid_method,paid_fx_cny_per_usd,paid_amount_cny_fen,account:affiliates(org_id)' + (includeFlags ? ',owner:affiliates(risks:affiliate_commissions(id,flags))' : '')
  let q = withFilters(pageQuery(db, 'affiliate_payouts', fields, f.cursor), f)
  if (includeFlags)
    q = q
      .neq('owner.risks.flags', '{}')
      .order('id', { referencedTable: 'owner.risks', ascending: false })
      .limit(5, { referencedTable: 'owner.risks' })
  if (f.period) q = q.eq('period', f.period)
  const scoped = await scopedTo(db, q, f)
  if (!scoped) return toPage([] as Payout[], (r) => r)
  return toPage(payout.array().parse(checked(await scoped)), (r) => r)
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
