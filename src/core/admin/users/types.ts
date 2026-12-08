import type { Enrollment } from '@/core/affiliate/enrollment'
import type { AdminUserIdentity } from '../user-identity/types'
import type { UserReferrer } from './list-types'

// /admin/users data shapes (ARCHITECTURE §10). credits = paid pool, freeCredits = free pool.

export type LedgerEntry = {
  id: string
  createdAt: string
  pool: 'free' | 'paid'
  kind: string
  delta: number
  balanceAfter: number
  // The reason without its 「· 操作人 <uuid>」 suffix; the admin it named is `actor`.
  reason: string
  actor: AdminUserIdentity | null
}

export type UserDetail = {
  id: string
  email: string | null
  phone: string | null
  createdAt: string
  role: 'user' | 'admin'
  credits: number
  freeCredits: number
  paidUntil: string | null
  bannedAt: string | null
  membership?: Enrollment | null
  // Who brought the account in; filled by loadUserDetail, null when nobody did.
  referrer?: UserReferrer | null
  signupIp: string | null
}

