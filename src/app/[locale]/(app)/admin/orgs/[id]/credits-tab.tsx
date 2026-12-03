import type { SupabaseClient } from '@supabase/supabase-js'

import { loadOrgHeld, loadOrgPromoSheets, PROMO_SHEETS_SHOWN, type OrgDetail } from '@/core/admin/orgs'
import { GrantForm, LedgerTable, PoolPair, PromoSheets } from '@/core/admin/orgs-ui'

import { grantOrgAction } from '../actions'

// 积分 (Owner 2026-12-03): both pools with what members still hold, 线下到账 / 后台更正 behind the
// shared confirm dialog (same grantOrgAction and admin_org_grant as before), this org's monthly
// grant sheets read-only, and the ledger with who wrote each row.
export async function CreditsTab({ db, detail }: { db: SupabaseClient; detail: OrgDetail }) {
  const { org, packages } = detail
  const [held, sheets] = await Promise.all([loadOrgHeld(db, org.id), loadOrgPromoSheets(db, org.id)])
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <PoolPair detail={detail} held={held} now={new Date()} />
      </div>
      <GrantForm orgId={org.id} orgName={org.name} pool={org.poolCredits} packages={packages} grant={grantOrgAction} />
      <PromoSheets orgName={org.name} sheets={sheets} shown={PROMO_SHEETS_SHOWN} />
      <LedgerTable rows={detail.ledger} />
    </>
  )
}
