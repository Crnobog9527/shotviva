'use client'

import { XIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { accountLabel, formatAdminPhone } from '../users/label'
import type { UserDetailData } from '../users/detail-types'
import { USER_TIERS, type UserTier } from '../users/list-types'
import { RefusalFlag, TierBadge, UserStatus } from './badges'
import { USERS_COPY } from './copy'
import { detailIdentity } from './detail-identity'
import { ContactEmailLine, IdentityTags } from './user-identity'

const COPY = USERS_COPY.dialog

const asTier = (tier: string | null): UserTier => USER_TIERS.find((known) => known === tier) ?? 'free'

// Who this is, in full (email, phone, id: only admins open this), with the plan and the status
// beside the name, then who the account is (referrer, enterprise seat, affiliate status: the shared
// identity tags every admin table shows) and the most used actions. Stays put while the body
// scrolls, so the referrer and enterprise stay in view on every tab.
export function UserDialogHeader({ userId, data, actions }: { userId: string; data: UserDetailData | undefined; actions?: ReactNode }) {
  const user = data?.user
  return (
    <header className="flex items-start gap-3 border-b border-border px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3 md:px-6 md:py-4">
      {/* One shrinkable column: an auto column would grow to the longest unbroken address (PR 1137, 409px at 375). */}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <DialogPrimitive.Title className="min-w-0 truncate text-lg font-semibold">{user ? accountLabel(user) : USERS_COPY.title}</DialogPrimitive.Title>
          {user ? <TierBadge tier={asTier(data.extras.subscription.tier)} paidUntil={user.paidUntil} className="flex items-center gap-2" /> : null}
          {user ? <UserStatus role={user.role} bannedAt={user.bannedAt} /> : null}
          <HeaderRefusalFlag data={data} />
        </div>
        <DialogPrimitive.Description asChild>
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
            <Fact term={COPY.email} value={user ? (user.email ?? COPY.none) : '…'} />
            <Fact term={COPY.phone} value={user ? (formatAdminPhone(user.phone) ?? COPY.none) : '…'} />
            <Fact term={COPY.id} value={userId} />
          </dl>
        </DialogPrimitive.Description>
        <HeaderIdentity data={data} />
        {actions ? <div className="pt-1.5">{actions}</div> : null}
      </div>
      <DialogPrimitive.Close aria-label={COPY.close} className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground">
        <XIcon className="size-5" aria-hidden="true" />
      </DialogPrimitive.Close>
    </header>
  )
}

function HeaderIdentity({ data }: { data: UserDetailData | undefined }) {
  if (!data) return null
  const user = detailIdentity(data)
  return (
    <>
      <ContactEmailLine user={user} />
      <IdentityTags user={user} />
    </>
  )
}

function Fact({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex min-w-0 gap-1.5">
      <dt className="shrink-0">{term}</dt>
      <dd className="min-w-0 font-mono break-all text-foreground select-all">{value}</dd>
    </div>
  )
}

// Face-swap refusals (ARCHITECTURE §5.1a, T81): the red flag beside the status at three or more
// in 24 hours; the counts are on 其他.
function HeaderRefusalFlag({ data }: { data: UserDetailData | undefined }) {
  if (!data) return null
  const { flagged, last24h } = data.extras.identityRefusals
  return <RefusalFlag flagged={flagged} last24h={last24h} />
}
