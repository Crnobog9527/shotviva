import type { SupabaseClient } from '@supabase/supabase-js'

import type { OrgDetail } from '@/core/admin/orgs'
import { OrgEarnings, type EarningCommission, type EarningPayout } from '@/core/admin/orgs-ui'
import { commissions, parseFilters, payouts, type Commission, type Payout } from '@/core/affiliate/admin'

const toCommission = (r: Commission): EarningCommission => ({
  id: r.id, createdAt: r.created_at, paymentId: r.payment_id, level: r.level, rateBp: r.rate_bp, baseUsd: r.base_usd, amount: r.amount, status: r.status,
})
const toPayout = (r: Payout): EarningPayout => ({
  id: r.id, period: r.period, amount: r.amount, payable: r.payable, status: r.status, paidAt: r.paid_at, paidCnyFen: r.paid_amount_cny_fen, reference: r.paid_reference,
})

// 佣金与结算 (Owner 2026-12-03): the first page of the org account's commissions and statements,
// through the same reads 联盟营销 uses (filtered by affiliate), unchanged. Read-only.
export async function EarningsTab({ db, detail }: { db: SupabaseClient; detail: OrgDetail }) {
  const account = detail.affiliate?.userId ?? null
  if (!account) return <OrgEarnings account={null} commissions={[]} commissionsMore={false} payouts={[]} payoutsMore={false} />
  const filters = parseFilters({ tab: 'commissions', affiliate: account })
  if (!filters.success) throw new Error('org earnings: affiliate filter rejected')
  const [c, p] = await Promise.all([commissions(db, filters.data), payouts(db, { ...filters.data, tab: 'payouts' })])
  return (
    <OrgEarnings
      account={account}
      commissions={c.items.map(toCommission)}
      commissionsMore={c.nextCursor !== null}
      payouts={p.items.map(toPayout)}
      payoutsMore={p.nextCursor !== null}
    />
  )
}
