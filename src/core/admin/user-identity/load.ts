import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { logger } from '@/core/logger'

import { readUserIdentities } from './identity'
import { BINDING_COLUMNS, bindingRow, referrersFor, type Binding } from './referrer'
import { unknownIdentity, type AdminUserIdentity, type UserIdentity, type UserReferrer } from './types'

// The one read behind every admin screen that names a person (Owner 2026-12-08). For a page of user
// ids it makes a fixed number of database reads, whatever the page size:
//   profiles      role, ban and referral binding, by primary key (one read)
//   identity.ts   affiliates, admin_user_labels, org_members, orgs (four reads)
//   referrer.ts   the binding's partners and their orgs (two reads)
//   buyer_contact_emails  the unverified payment-page email (one read)
// Email and phone come live from Auth, never copied (ARCHITECTURE §10): one call per distinct
// person, all at once, as the payment list always did. A screen that already has them (the user
// list's admin_list_users) passes contacts: false. Every part fails on its own: a failed read
// leaves that part empty and the screen still names the person.

const profileRow = bindingRow.extend({
  role: z.enum(['user', 'admin']).catch('user'),
  banned_at: z.string().nullable(),
})
type Profile = z.infer<typeof profileRow>

type Contact = { email: string | null; phone: string | null }

const contactEmailRow = z.object({ user_id: z.string(), email: z.string() })

async function soft<T>(what: string, work: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await work()
  } catch (error) {
    logger.warn('admin.user_identity.read_failed', { what, error })
    return fallback
  }
}

async function readProfiles(db: SupabaseClient, ids: string[]): Promise<Profile[]> {
  const { data, error } = await db.from('profiles').select(`id,role,banned_at,${BINDING_COLUMNS}`).in('id', ids)
  if (error) throw new Error(error.message)
  return z.array(profileRow).parse(data ?? [])
}

// Our own table, so it is read even when the screen already has Auth's contacts.
async function readContactEmails(db: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const { data, error } = await db.from('buyer_contact_emails').select('user_id,email').in('user_id', ids)
  if (error) throw new Error(error.message)
  return new Map(z.array(contactEmailRow).parse(data ?? []).map((row) => [row.user_id, row.email]))
}

async function readContacts(db: SupabaseClient, ids: string[]): Promise<Map<string, Contact>> {
  const found = await Promise.all(
    ids.map(async (id) => {
      const user = (await db.auth.admin.getUserById(id)).data.user
      // Auth gives "" (not null) for a phone sign-up's email.
      return [id, { email: user?.email || null, phone: user?.phone || null }] as const
    }),
  )
  return new Map(found)
}

type Parts = {
  profiles: Map<string, Profile>
  identities: Map<string, UserIdentity> | null
  referrers: Map<string, UserReferrer>
  contacts: Map<string, Contact>
  contactEmails: Map<string, string>
}

function assemble(id: string, parts: Parts): AdminUserIdentity {
  const profile = parts.profiles.get(id)
  return {
    ...unknownIdentity(id),
    ...parts.contacts.get(id),
    ...(profile ? { role: profile.role, bannedAt: profile.banned_at } : {}),
    identity: parts.identities?.get(id) ?? null,
    referrer: parts.referrers.get(id) ?? null,
    contactEmail: parts.contactEmails.get(id) ?? null,
  }
}

export async function loadUserIdentities(
  db: SupabaseClient,
  ids: readonly string[],
  options: { contacts?: boolean } = {},
): Promise<Map<string, AdminUserIdentity>> {
  const list = [...new Set(ids)]
  if (list.length === 0) return new Map()
  const [profiles, identities, contacts, contactEmails] = await Promise.all([
    soft('profiles', () => readProfiles(db, list), [] as Profile[]),
    soft<Map<string, UserIdentity> | null>('identity', () => readUserIdentities(db, list), null),
    options.contacts === false ? new Map<string, Contact>() : soft('contacts', () => readContacts(db, list), new Map<string, Contact>()),
    soft('contact_emails', () => readContactEmails(db, list), new Map<string, string>()),
  ])
  const referrers = await soft('referrers', () => referrersFor(db, profiles as Binding[]), new Map<string, UserReferrer>())
  const parts: Parts = { profiles: new Map(profiles.map((p) => [p.id, p])), identities, referrers, contacts, contactEmails }
  return new Map(list.map((id) => [id, assemble(id, parts)]))
}

// The same for one account (the user dialog), with the referrer's contacts left to the caller.
export async function loadUserIdentity(db: SupabaseClient, id: string, options: { contacts?: boolean } = {}): Promise<AdminUserIdentity> {
  return (await loadUserIdentities(db, [id], options)).get(id) ?? unknownIdentity(id)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// A page's people in one read, as a lookup a table can call per cell: blanks and anything that is
// not an account id are skipped, and a person the read did not return is still named by id.
export async function identityLookup(
  db: SupabaseClient,
  ids: ReadonlyArray<string | null | undefined>,
  options: { contacts?: boolean } = {},
): Promise<(id: string) => AdminUserIdentity> {
  const found = await loadUserIdentities(db, ids.filter((id): id is string => typeof id === 'string' && UUID.test(id)), options)
  return (id) => found.get(id) ?? unknownIdentity(id)
}
