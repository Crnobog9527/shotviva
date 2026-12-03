import dynamic from 'next/dynamic'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { Button } from '@/core/ui/button'

import type { UserDetailData } from '../users/detail-types'
import { BindPartnerButton } from './bind-partner-button'
import { USERS_COPY } from './copy'
import { DETAIL_COPY } from './detail-copy'
import { ReferrerFacts } from './referrer'
import type { UserAdminActions } from './user-actions'

const COPY = DETAIL_COPY.channels

// Keep the profile's focus scope mounted while its optional enrollment panel loads.
const CreateMember = dynamic(() => import('@/core/affiliate/admin/client').then((m) => m.CreateMember), { loading: () => null })

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid content-start gap-2 rounded-lg border border-border p-4 text-sm">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  )
}

// 渠道与企业: who brought the account in and 绑定渠道, the enterprise seat (with a link to that
// enterprise) and 设为企业主管理员, then the affiliate panel (联盟功能开时).
export function UserChannels({ data, actions }: { data: UserDetailData; actions: UserAdminActions }) {
  const { user, extras } = data
  const banned = user.bannedAt !== null
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Block title={COPY.referrer}>
          {user.referrer ? (
            <dl className="grid gap-1 text-xs text-muted-foreground">
              <ReferrerFacts referrer={user.referrer} />
            </dl>
          ) : (
            <p className="text-muted-foreground">{COPY.noReferrer}</p>
          )}
          <BindPartnerButton userId={user.id} banned={banned} referrer={user.referrer} actions={actions} />
        </Block>
        <Block title={COPY.org}>
          <OrgSeat identity={extras.identity} />
          {/* Opens the new-org form on /admin/orgs with this account filled in as the owner. */}
          {banned ? null : (
            <Button variant="outline" className="justify-self-start" asChild>
              <Link href={`/admin/orgs?owner=${encodeURIComponent(user.id)}`}>{USERS_COPY.actions.setOrgOwner}</Link>
            </Button>
          )}
        </Block>
      </div>
      {user.membership !== undefined && <CreateMember userId={user.id} member={user.membership} />}
    </div>
  )
}

function OrgSeat({ identity }: { identity: UserDetailData['extras']['identity'] }) {
  if (identity === null) return <p className="text-muted-foreground">{COPY.orgUnavailable}</p>
  const { org, affiliate } = identity
  return (
    <>
      {org ? (
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span>{COPY.orgSeat(org.role, org.name ?? USERS_COPY.identity.unknownOrg)}</span>
          <Link href={`/admin/orgs/${encodeURIComponent(org.id)}`} className="text-primary hover:underline">{COPY.openOrg}</Link>
        </p>
      ) : (
        <p className="text-muted-foreground">{COPY.noOrg}</p>
      )}
      {affiliate ? <p className="text-muted-foreground">{COPY.affiliate}：{USERS_COPY.identity.affiliate(affiliate.status)}</p> : null}
    </>
  )
}
