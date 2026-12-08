import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import type { SupabaseClient } from '@supabase/supabase-js'

import { loadUserIdentities, loadUserIdentity } from './load'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const P = '44444444-4444-4444-8444-444444444444'
const ORG = '55555555-5555-4555-8555-555555555555'
const PORG = '66666666-6666-4666-8666-666666666666'

type Row = Record<string, unknown>

// A query builder over in-memory tables that applies .in/.eq/.not like PostgREST would, and records
// every table read and every Auth call, so the tests can count round trips.
function fakeDb(tables: Record<string, Row[]>, opts: { failing?: string[]; users?: Record<string, { email?: string; phone?: string }> } = {}) {
  const reads: string[] = []
  const authCalls: string[] = []
  const db = {
    from(table: string) {
      reads.push(table)
      let rows = tables[table] ?? []
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.in = (col: string, values: unknown[]) => { rows = rows.filter((r) => values.includes(r[col])); return q }
      q.eq = (col: string, value: unknown) => { rows = rows.filter((r) => r[col] === value); return q }
      q.not = (col: string) => { rows = rows.filter((r) => r[col] !== null && r[col] !== undefined); return q }
      q.then = (resolve: (v: unknown) => void) =>
        resolve(opts.failing?.includes(table) ? { data: null, error: { message: 'boom' } } : { data: rows, error: null })
      return q
    },
    auth: {
      admin: {
        getUserById: async (id: string) => {
          authCalls.push(id)
          const user = opts.users?.[id]
          return { data: { user: user ? { id, email: user.email ?? '', phone: user.phone ?? '' } : null } }
        },
      },
    },
  }
  return { db: db as unknown as SupabaseClient, reads, authCalls }
}

const profile = (id: string, extra: Row = {}): Row => ({
  id, role: 'user', banned_at: null, referred_by: null, referred_at: null, referred_source: null, referred_member: null, referred_via: null, ...extra,
})

// A: referred by an enterprise partner, an org member, with a note. B: an affiliate with its own
// admin_label and note, banned. C: nobody referred it, no seat, no note.
const TABLES = {
  profiles: [
    profile(A, { referred_by: P, referred_at: '2026-12-01T07:43:00Z', referred_source: 'org_l1' }),
    profile(B, { banned_at: '2026-12-02T00:00:00Z' }),
    profile(C),
    profile(P, { role: 'admin' }),
  ],
  affiliates: [
    { user_id: B, status: 'active', admin_label: 'KOC 小王', admin_note: '小红书', slug: 'wang', org_id: null, name: null },
    { user_id: P, status: 'active', admin_label: null, admin_note: null, slug: 'acme', org_id: PORG, name: null },
  ],
  admin_user_labels: [{ user_id: A, label: '周姐介绍的餐厅' }],
  org_members: [{ user_id: A, org_id: ORG, role: 'member', status: 'active' }],
  buyer_contact_emails: [{ user_id: A, email: 'paid@example.test' }],
  orgs: [{ id: ORG, name: '凉山州天财商龙' }, { id: PORG, name: '成都迅手' }],
}

describe('loadUserIdentities', () => {
  it('reads a whole page in a fixed number of table reads and one Auth call per distinct person', async () => {
    const { db, reads, authCalls } = fakeDb(TABLES, { users: { [A]: { phone: '8618481573641' }, [B]: { email: 'b@example.test', phone: '8613000000001' } } })
    const out = await loadUserIdentities(db, [A, B, C, A, B])
    expect(reads.sort()).toEqual(['admin_user_labels', 'affiliates', 'affiliates', 'buyer_contact_emails', 'org_members', 'orgs', 'orgs', 'profiles'].sort())
    expect(authCalls.sort()).toEqual([A, B, C].sort())
    expect(out.size).toBe(3)
    expect(out.get(A)).toEqual({
      id: A,
      email: null,
      phone: '8618481573641',
      contactEmail: 'paid@example.test',
      role: 'user',
      bannedAt: null,
      identity: { label: '周姐介绍的餐厅', affiliate: null, org: { id: ORG, role: 'member', name: '凉山州天财商龙' } },
      referrer: expect.objectContaining({ partnerId: P, name: '成都迅手', enterprise: true, source: 'org_l1' }),
    })
    expect(out.get(B)).toMatchObject({
      email: 'b@example.test',
      bannedAt: '2026-12-02T00:00:00Z',
      identity: { label: 'KOC 小王', affiliate: { status: 'active', note: '小红书' }, org: null },
      referrer: null,
    })
  })

  it('leaves referrer, org and note empty for an account that has none', async () => {
    const { db } = fakeDb(TABLES)
    const c = (await loadUserIdentities(db, [C])).get(C)
    expect(c).toEqual({ id: C, email: null, phone: null, contactEmail: null, role: 'user', bannedAt: null, identity: { label: null, affiliate: null, org: null }, referrer: null })
  })

  it('makes the same reads for fifty people as for one', async () => {
    const many = Array.from({ length: 50 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
    const one = fakeDb(TABLES)
    await loadUserIdentities(one.db, [A], { contacts: false })
    const fifty = fakeDb(TABLES)
    await loadUserIdentities(fifty.db, [A, ...many], { contacts: false })
    expect(fifty.reads.length).toBe(one.reads.length)
  })

  it('skips Auth when the screen already has the contacts', async () => {
    const { db, authCalls } = fakeDb(TABLES)
    await loadUserIdentities(db, [A, B], { contacts: false })
    expect(authCalls).toEqual([])
  })

  it('does nothing for an empty page', async () => {
    const { db, reads, authCalls } = fakeDb(TABLES)
    expect((await loadUserIdentities(db, [])).size).toBe(0)
    expect([...reads, ...authCalls]).toEqual([])
  })

})

describe('loadUserIdentities when a read fails', () => {
  it('still names everyone when a read fails, with only that part missing', async () => {
    const seats = fakeDb(TABLES, { failing: ['org_members'] })
    const a = (await loadUserIdentities(seats.db, [A], { contacts: false })).get(A)
    expect(a?.identity).toBeNull()
    expect(a?.referrer?.partnerId).toBe(P)

    const profiles = fakeDb(TABLES, { failing: ['profiles'], users: { [B]: { email: 'b@example.test' } } })
    const b = (await loadUserIdentities(profiles.db, [B])).get(B)
    expect(b).toMatchObject({ email: 'b@example.test', role: 'user', bannedAt: null, referrer: null })
    expect(b?.identity?.label).toBe('KOC 小王')
  })

  // The code can be live before migration 2060 reaches the database.
  it('shows everyone without a payment-page email when that table cannot be read', async () => {
    const emails = fakeDb(TABLES, { failing: ['buyer_contact_emails'] })
    const a = (await loadUserIdentities(emails.db, [A], { contacts: false })).get(A)
    expect(a?.contactEmail).toBeNull()
    expect(a?.identity?.label).toBe('周姐介绍的餐厅')
  })

  it('loads one account for the dialog, and names a missing one by id', async () => {
    const { db } = fakeDb(TABLES)
    expect((await loadUserIdentity(db, P, { contacts: false })).role).toBe('admin')
    const gone = await loadUserIdentity(db, '77777777-7777-4777-8777-777777777777')
    expect(gone).toMatchObject({ email: null, phone: null, identity: { label: null, affiliate: null, org: null }, referrer: null })
  })
})
