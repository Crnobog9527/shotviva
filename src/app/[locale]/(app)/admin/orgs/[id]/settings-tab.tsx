import type { SupabaseClient } from '@supabase/supabase-js'

import { loadOrgPromoPartner, type OrgDetail } from '@/core/admin/orgs'
import { isAffiliateEnabled } from '@/core/affiliate/feature'
import { AffiliateCard, OrgEditForm, SetupOverview, TransferOwnerForm } from '@/core/admin/orgs-ui'

import { saveOrgAction, searchUsersAction, transferOwnerAction } from '../actions'

// 设置 (Owner 2026-12-03): what the org has switched on, in one place (workspace, enterprise affiliate,
// channel partner, the affiliate account and its rates), then the same edit form and owner
// transfer as before. Suspending the workspace now asks first; the actions are unchanged.
export async function SettingsTab({ db, detail }: { db: SupabaseClient; detail: OrgDetail }) {
  const { org, caps, affiliate } = detail
  const [partner, programOn] = await Promise.all([loadOrgPromoPartner(db, org.id), isAffiliateEnabled()])
  return (
    <>
      <SetupOverview org={org} affiliate={affiliate} partner={partner} programOn={programOn} />
      {affiliate ? <AffiliateCard affiliate={affiliate} levels={org.affiliateLevels} /> : null}
      <OrgEditForm key={org.updatedAt} org={org} caps={caps} memberCount={detail.memberTotal} save={saveOrgAction} />
      <TransferOwnerForm
        key={`owner-${org.ownerUserId}`}
        orgId={org.id}
        ownerId={org.ownerUserId}
        ownerLabel={detail.ownerAccount ?? org.ownerUserId}
        updatedAt={org.updatedAt}
        search={searchUsersAction}
        transfer={transferOwnerAction}
      />
    </>
  )
}
