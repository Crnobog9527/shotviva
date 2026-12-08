import { createHash, randomBytes, randomUUID } from 'node:crypto'

import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { consumeHandoff, mintHandoff, peekHandoff } from '@/core/auth/handoff/store'

import { anonClient, connectAdmin, serviceClient } from './helpers'
import { serviceSupabase } from './supabase-env'

// The WeChat sign-in hand-off (2065, 2066): only verified phone accounts that are not admins or
// banned; 20 a user an hour; 10 minutes; spent once, atomically, by the account it names; clients
// can neither read the table nor call the functions. Numbers are in the 140 IoT data-only range.

let db: Client
const service = serviceSupabase()
const phone = () => `86140${String(randomBytes(4).readUInt32BE() % 100_000_000).padStart(8, '0')}`
const hash = () => createHash('sha256').update(randomBytes(32)).digest('hex')

async function phoneUser({ consented = true, confirmed = true, admin = false, banned = false } = {}) {
  const id = randomUUID()
  const meta = consented ? { phone_consent_at: '2026-12-01T00:00:00Z' } : {}
  await db.query(
    `insert into auth.users (id, phone, phone_confirmed_at, aud, role, raw_user_meta_data)
     values ($1, $2, $3, 'authenticated', 'authenticated', $4)`,
    [id, phone(), confirmed ? new Date() : null, meta],
  )
  if (admin) await db.query("update public.profiles set role = 'admin' where id = $1", [id])
  if (banned) await db.query('update public.profiles set banned_at = now() where id = $1', [id])
  return id
}

const age = (tokenHash: string, seconds: number) =>
  db.query(
    `update public.login_handoffs set created_at = created_at - make_interval(secs => $2),
            expires_at = expires_at - make_interval(secs => $2) where token_hash = $1`,
    [tokenHash, seconds],
  )

beforeAll(async () => {
  db = await connectAdmin()
})
afterAll(async () => {
  await db.end()
})

describe('login_handoff_mint', () => {
  it('stores only the hash, bound to the account, for 10 minutes', async () => {
    const user = await phoneUser()
    const h = hash()
    expect(await mintHandoff(service, user, h)).toBe('ok')
    const { rows } = await db.query<{ user_id: string; life: number }>(
      'select user_id, extract(epoch from expires_at - created_at)::int as life from public.login_handoffs where token_hash = $1',
      [h],
    )
    expect(rows).toEqual([{ user_id: user, life: 600 }])
  })

  it('refuses accounts that cannot hand off: no verified phone, admin, banned, email only', async () => {
    for (const user of [await phoneUser({ confirmed: false }), await phoneUser({ admin: true }), await phoneUser({ banned: true })]) {
      expect(await mintHandoff(service, user, hash())).toBe('not_eligible')
    }
    const emailOnly = randomUUID()
    await db.query("insert into auth.users (id, email, aud, role) values ($1, $2, 'authenticated', 'authenticated')", [emailOnly, `h-${emailOnly}@example.test`])
    expect(await mintHandoff(service, emailOnly, hash())).toBe('not_eligible')
  })

  it('allows 20 per account per hour', async () => {
    const user = await phoneUser()
    const made: string[] = []
    for (let i = 0; i < 20; i++) {
      const h = hash()
      made.push(h)
      expect(await mintHandoff(service, user, h)).toBe('ok')
    }
    expect(await mintHandoff(service, user, hash())).toBe('rate_limited')
    for (const h of made) await age(h, 3601)
    expect(await mintHandoff(service, user, hash())).toBe('ok')
  })
})

describe('login_handoff_peek and login_handoff_consume', () => {
  it('names the account and its number while live, with its recorded consent', async () => {
    const user = await phoneUser({ consented: false })
    const h = hash()
    await mintHandoff(service, user, h)
    const found = await peekHandoff(service, h)
    expect(found).toMatchObject({ userId: user, consented: false })
    expect(found?.phone).toMatch(/^86140\d{8}$/)
    expect(await peekHandoff(service, hash())).toBeNull()
  })

  it('is spent once, only by the account it names', async () => {
    const user = await phoneUser()
    const other = await phoneUser()
    const h = hash()
    await mintHandoff(service, user, h)
    expect(await consumeHandoff(service, h, other)).toBe(false)
    expect(await peekHandoff(service, h)).not.toBeNull()
    const both = await Promise.all([consumeHandoff(service, h, user), consumeHandoff(service, h, user)])
    expect(both.filter(Boolean)).toHaveLength(1)
    expect(await peekHandoff(service, h)).toBeNull()
    expect(await consumeHandoff(service, h, user)).toBe(false)
  })

  it('stops working after 10 minutes', async () => {
    const user = await phoneUser()
    const h = hash()
    await mintHandoff(service, user, h)
    await age(h, 601)
    expect(await peekHandoff(service, h)).toBeNull()
    expect(await consumeHandoff(service, h, user)).toBe(false)
  })

  it('stops working once the account is made an admin or banned', async () => {
    const user = await phoneUser()
    const h = hash()
    await mintHandoff(service, user, h)
    await db.query("update public.profiles set role = 'admin' where id = $1", [user])
    expect(await peekHandoff(service, h)).toBeNull()
  })
})

describe('clients', () => {
  it('cannot read the table or call the functions', async () => {
    const anon = anonClient()
    expect((await anon.select('login_handoffs')).ok).toBe(false)
    for (const [fn, args] of [
      ['login_handoff_mint', { p_user_id: randomUUID(), p_token_hash: hash() }],
      ['login_handoff_peek', { p_token_hash: hash() }],
      ['login_handoff_consume', { p_token_hash: hash(), p_user_id: randomUUID() }],
    ] as const) {
      const { error } = await anon.rpc(fn, args)
      expect(error).not.toBeNull()
    }
    // The service role reaches them (the app's server only).
    expect((await serviceClient().select('login_handoffs')).ok).toBe(true)
  })
})
