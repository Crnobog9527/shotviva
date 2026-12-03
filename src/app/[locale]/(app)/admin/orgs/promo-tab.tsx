import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ORGS_COPY as COPY } from '@/core/admin/orgs'
import { parseFilters, PayoutsView, PromoView } from '@/core/affiliate/admin'
import { isAffiliateEnabled } from '@/core/affiliate/feature'
import { createAdminSupabase } from '@/core/auth'

import { batchPromoAction, saveAffiliate } from '../affiliates/actions'

type Search = Record<string, string | string[] | undefined>

// The affiliate actions refuse while the program is off, so both tabs say so instead of offering
// forms that would 404, and read nothing.
function ProgramOff() {
  return (
    <p className="rounded-lg border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
      {COPY.promoOff}{' '}
      <Link href="/admin/affiliates" className="text-primary underline-offset-4 hover:underline">{COPY.promoOffLink}</Link>
    </p>
  )
}

// 企业客户 › 月度发放单 (Owner 2026-12-03): the promotion grant sheets, top-ups and the channel
// partner switch, which sat under 联盟营销. Same view, same filters (month, sheet, q, page) and the
// same two server actions as before; only the address changed.
export async function PromoTab({ search }: { search: Search }) {
  if (!(await isAffiliateEnabled())) return <ProgramOff />
  const parsed = parseFilters({ ...search, tab: 'promo' })
  if (!parsed.success) notFound()
  return <PromoView db={createAdminSupabase()} filters={parsed.data} action={saveAffiliate} batch={batchPromoAction} />
}

// 企业客户 › 企业结算单 (Owner 2026-12-03): the settlement statements of org affiliate accounts,
// which were mixed with the personal ones under 联盟营销 › 结算单. Same view, same forms and the
// same server action; the list is narrowed to org accounts (scope 'org') and `q` is an org name.
// The address's own tab and scope are overridden, so no other list can be reached from here.
export async function PayoutsTab({ search }: { search: Search }) {
  if (!(await isAffiliateEnabled())) return <ProgramOff />
  const parsed = parseFilters({ ...search, tab: 'payouts', scope: 'org' })
  if (!parsed.success) notFound()
  return <PayoutsView db={createAdminSupabase()} filters={parsed.data} action={saveAffiliate} />
}
