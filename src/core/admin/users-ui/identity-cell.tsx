'use client'

import type { ReactNode } from 'react'

import { Badge } from '@/core/ui/badge'

import type { AdminUserIdentity } from '../user-identity/types'
import { accountLabel, formatAdminPhone } from '../users/label'
import { USERS_COPY as COPY } from './copy'
import { ContactEmailLine, IdentityLines } from './user-identity'
import { UserLink } from './user-link'

type Props = {
  user: AdminUserIdentity
  // Admin and banned badges beside the name; off where the screen has its own status column.
  status?: boolean
  // The job a lookup should land on in the dialog (出图记录 rows).
  jobId?: string | null
  // Screen-specific facts under the identity (e.g. 发起支付未完成's language and WeChat flags).
  children?: ReactNode
}

// A person in any admin table or card (Owner 2026-12-08), the way the user list shows them: the
// email (else the phone) opening the user dialog, the phone under an email, the payment-page email,
// then the referrer, the admin's note, the org seat and affiliate status. Stacks, so wide tables stay as wide as before.
// Email and phone in full: only admins see these pages (ARCHITECTURE §10.a).
export function UserIdentityCell({ user, status = true, jobId = null, children }: Props) {
  const label = accountLabel(user)
  return (
    <div className="grid min-w-0 gap-0.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <UserLink userId={user.id} jobId={jobId} className="min-w-0 truncate font-medium" title={COPY.open(label)}>
          {label}
        </UserLink>
        {status ? <StatusBadges user={user} /> : null}
      </div>
      {user.email && user.phone ? <span className="font-mono text-xs text-muted-foreground">{formatAdminPhone(user.phone)}</span> : null}
      <ContactEmailLine user={user} />
      <IdentityLines user={user} />
      {children}
    </div>
  )
}

function StatusBadges({ user }: { user: AdminUserIdentity }) {
  return (
    <>
      {user.role === 'admin' ? <Badge variant="secondary">{COPY.admin}</Badge> : null}
      {user.bannedAt ? <Badge variant="destructive">{COPY.banned}</Badge> : null}
    </>
  )
}
