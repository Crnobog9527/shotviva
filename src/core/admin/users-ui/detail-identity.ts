import type { AdminUserIdentity } from '../user-identity/types'
import type { UserDetailData } from '../users/detail-types'

// The dialog's account as the shared identity (user-identity): loadUserDetail fills the referrer and
// extras.identity from the same loader the lists use, so the header shows the same tags.
export function detailIdentity({ user, extras }: UserDetailData): AdminUserIdentity {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    contactEmail: extras.contactEmail,
    role: user.role,
    bannedAt: user.bannedAt,
    identity: extras.identity,
    referrer: user.referrer ?? null,
  }
}
