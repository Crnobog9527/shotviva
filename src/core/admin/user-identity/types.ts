// Who an account is, the same on every admin screen that names a person (Owner 2026-12-08: the
// user list, the user dialog, 付款记录, 发起支付未完成, 拒付 …). One loader (load.ts) reads it for a
// whole page of user ids; one set of components (users-ui/identity-cell.tsx) shows it.

// referred_source (0900, 1640, 1680): signup / first_checkout / admin for a personal partner's
// link; org_l1 / org_l2 for an enterprise account's level one or two customer. memberId is the
// staff member who invited an org customer, viaId the level-one customer a level-two came through.
// The three contact fields are filled on the user dialog only (Auth reads), absent elsewhere.
export type UserReferrer = {
  partnerId: string
  name: string
  slug: string
  status: string
  enterprise: boolean
  source: string | null
  at: string | null
  memberId: string | null
  viaId: string | null
  partnerContact?: string | null
  memberContact?: string | null
  viaContact?: string | null
}

// The admin's note for the account (an affiliate's admin_label, else admin_user_labels, 1994), its
// affiliate status and the affiliate admin's note, and its org seat (owner or member, which org).
export type UserIdentity = {
  label: string | null
  affiliate: { status: string; note: string | null } | null
  org: { id: string; role: 'owner' | 'member'; name: string | null } | null
}

export type AdminUserIdentity = {
  id: string
  email: string | null
  // auth.users.phone, E.164 digits without '+' (T63).
  phone: string | null
  // The email typed on Waffo's payment page (buyer_contact_emails, 2060, Owner 2026-12-08):
  // unverified, never a sign-in identifier; for admin viewing and order contact only.
  contactEmail: string | null
  role: 'user' | 'admin'
  bannedAt: string | null
  // Null when that read failed: the screen still shows the person, and the dialog says so.
  identity: UserIdentity | null
  // The affiliate partner who brought the account in (联盟营销 上家); null when nobody did.
  referrer: UserReferrer | null
}

// A person the identity read missed (deleted account, failed read) is still named by id, with the
// same link to the dialog.
export const unknownIdentity = (id: string): AdminUserIdentity => ({
  id, email: null, phone: null, contactEmail: null, role: 'user', bannedAt: null, identity: null, referrer: null,
})
