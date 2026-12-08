import type { ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { identityLookup, type AdminUserIdentity } from '@/core/admin/user-identity'
import { UserIdentityCell } from '@/core/admin/users-ui'

// Who a person on these pages is (Owner 2026-12-08): the same block as the user list and the
// order tables (phone, email, referrer, admin note, enterprise seat), read once per page, and a
// click opens the user dialog. Raw account ids were all the affiliate pages showed before.

export type Who = (id: string) => AdminUserIdentity

export const PEOPLE_COPY = { openDossier: '打开联盟档案', attribution: '查归因' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Email and phone come from Auth, one call per person; past this many people on one page the
// page shows the rest of the block (note, referrer, seat) without them rather than wait.
const CONTACTS_UP_TO = 100

export function peopleOn(db: SupabaseClient, ids: ReadonlyArray<string | null | undefined>): Promise<Who> {
  const distinct = new Set(ids.filter(Boolean)).size
  return identityLookup(db, ids, { contacts: distinct <= CONTACTS_UP_TO })
}

// A person in a table cell or a fact; '—' when there is none. A value that is not an account id
// (an audit target can be a payout or a commission) is shown as it is. `children` go under the
// person, such as a link to their affiliate dossier.
export function Person({ who, id, children }: { who: Who; id: string | null | undefined; children?: ReactNode }) {
  if (!id) return '—'
  if (!UUID.test(id)) return <span className="font-mono text-xs break-all">{id}</span>
  return <UserIdentityCell user={who(id)}>{children}</UserIdentityCell>
}
