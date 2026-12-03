import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ORGS_COPY as COPY } from '@/core/admin/orgs'
import { parseFilters, PromoView } from '@/core/affiliate/admin'
import { isAffiliateEnabled } from '@/core/affiliate/feature'
import { createAdminSupabase } from '@/core/auth'

import { batchPromoAction, saveAffiliate } from '../affiliates/actions'

type Search = Record<string, string | string[] | undefined>

// 企业客户 › 月度发放单 (Owner 2026-12-03): the promotion grant sheets, top-ups and the channel
// partner switch, which sat under 联盟营销. Same view, same filters (month, sheet, q, page) and the
// same two server actions as before; only the address changed. Those actions still refuse while
// the affiliate program is off, so the tab says so instead of offering forms that would 404.
export async function PromoTab({ search }: { search: Search }) {
  if (!(await isAffiliateEnabled())) {
    return (
      <p className="rounded-lg border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
        {COPY.promoOff}{' '}
        <Link href="/admin/affiliates" className="text-primary underline-offset-4 hover:underline">{COPY.promoOffLink}</Link>
      </p>
    )
  }
  const parsed = parseFilters({ ...search, tab: 'promo' })
  if (!parsed.success) notFound()
  return <PromoView db={createAdminSupabase()} filters={parsed.data} action={saveAffiliate} batch={batchPromoAction} />
}
