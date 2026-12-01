import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { parseRefCode } from '@/core/org/ref-code'
import { checked } from './read'
import { promoSheetSchema, SHEET_COLUMNS, type PromoSheet } from './promo-read'
import type { Filters } from './query'

// The grant sheet table of the promo tab (ARCHITECTURE §6.5 渠道商推广积分): one page of sheets for
// a month (default this month), a state and an enterprise, and the totals of the whole filtered set.
// Month-filtered reads use partner_promo_grants_list_idx (period desc, id desc); an enterprise filter
// the unique (org_id, period). Partners are a handful, so the totals read stays a few hundred rows.

export const PROMO_PAGE_SIZE = 30
const TOTALS_LIMIT = 5000
const ORG_MATCH_LIMIT = 50

export type PromoListFilter = { month: string; state?: Filters['sheet']; q?: string; page: number }
export type PromoTotals = { count: number; granted: number; grantedCount: number; pending: number; pendingCount: number; capped: boolean }
export type PromoListPage = { rows: PromoSheet[]; totals: PromoTotals; pages: number; noOrg: boolean }

export function promoListFilter(filters: Filters, now: Date): PromoListFilter {
  return { month: filters.month ?? now.toISOString().slice(0, 7), state: filters.sheet, q: filters.q, page: Number(filters.page ?? 1) }
}

// Orgs whose enterprise number is q (any case), else whose name contains q (as the org list does).
async function matchingOrgs(db: SupabaseClient, q: string): Promise<string[]> {
  const code = parseRefCode(q)
  const base = db.from('orgs').select('id')
  const query = code ? base.eq('ref_code', code) : base.ilike('name', '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%')
  return z.array(z.object({ id: z.uuid() })).parse(checked(await query.limit(ORG_MATCH_LIMIT))).map((r) => r.id)
}

// The filters both reads share, as PostgREST filters ([column, operator, value]).
function conditions(filter: PromoListFilter, orgs: string[] | null): [string, string, string][] {
  const out: [string, string, string][] = []
  if (filter.month !== 'all') out.push(['period', 'eq', filter.month])
  if (orgs) out.push(['org_id', 'in', `(${orgs.join(',')})`])
  if (filter.state === 'voided') out.push(['voided_at', 'not.is', 'null'])
  else if (filter.state) out.push(['status', 'eq', filter.state])
  if (filter.state === 'granted') out.push(['voided_at', 'is', 'null'])
  return out
}

const totalsRow = z.object({ status: z.string(), total: z.coerce.number(), voided_at: z.string().nullable() })

function totalsOf(rows: z.infer<typeof totalsRow>[]): PromoTotals {
  const granted = rows.filter((r) => r.status === 'granted' && !r.voided_at)
  const pending = rows.filter((r) => r.status === 'pending')
  const sum = (list: typeof rows) => list.reduce((total, r) => total + r.total, 0)
  return {
    count: rows.length, granted: sum(granted), grantedCount: granted.length, pending: sum(pending), pendingCount: pending.length,
    capped: rows.length >= TOTALS_LIMIT,
  }
}

const EMPTY: PromoTotals = { count: 0, granted: 0, grantedCount: 0, pending: 0, pendingCount: 0, capped: false }

export async function promoSheetList(db: SupabaseClient, filter: PromoListFilter): Promise<PromoListPage> {
  const orgs = filter.q ? await matchingOrgs(db, filter.q) : null
  if (orgs && orgs.length === 0) return { rows: [], totals: EMPTY, pages: 0, noOrg: true }
  const from = (filter.page - 1) * PROMO_PAGE_SIZE
  const where = conditions(filter, orgs)
  let page = db.from('partner_promo_grants').select(SHEET_COLUMNS)
  let totals = db.from('partner_promo_grants').select('status,total,voided_at')
  for (const [column, op, value] of where) {
    page = page.filter(column, op, value)
    totals = totals.filter(column, op, value)
  }
  const [pageRows, totalRows] = await Promise.all([
    page.order('period', { ascending: false }).order('id', { ascending: false }).range(from, from + PROMO_PAGE_SIZE - 1),
    totals.limit(TOTALS_LIMIT),
  ])
  const sums = totalsOf(z.array(totalsRow).parse(checked(totalRows)))
  return { rows: z.array(promoSheetSchema).parse(checked(pageRows)), totals: sums, pages: Math.ceil(sums.count / PROMO_PAGE_SIZE), noOrg: false }
}

/** This month's sheets of every partner, for the 临时追加 cards (unique (org_id, period) per partner). */
export async function promoMonthSheets(db: SupabaseClient, period: string): Promise<PromoSheet[]> {
  const rows = checked(await db.from('partner_promo_grants').select(SHEET_COLUMNS).eq('period', period).limit(500))
  return z.array(promoSheetSchema).parse(rows)
}
