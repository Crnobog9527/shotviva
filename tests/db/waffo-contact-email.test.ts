import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { loadUserIdentity } from '@/core/admin/user-identity'
import { handleWaffoWebhook, type WaffoWebhookDeps } from '@/core/billing/waffo'
import { buyerPrefillEmail } from '@/core/billing/waffo/contact-email'
import { paymentCodeEffects } from '@/core/billing'
import { site } from '@/site/site.config'

import { WAFFO_STORE, orderCompleted, signWaffo, waffoKeys } from '../fakes/waffo'
import { anonClient, connectAdmin, createUser, profileOf, serviceClient } from './helpers'
import { serviceSupabase } from './supabase-env'

// 联系邮箱 (2060): saved by the paid webhook next to the account, never into auth.users; the newest
// payment wins; clients can neither read nor write it. Fake data only.

let db: Client
let deps: WaffoWebhookDeps
const keys = waffoKeys()

beforeAll(async () => {
  db = await connectAdmin()
  const admin = serviceSupabase()
  deps = { db: admin, applyCodes: paymentCodeEffects(admin, site.growth.invite), products: site.billing.products, publicKey: keys.publicKey, storeId: WAFFO_STORE, mode: 'test', trackBuy: vi.fn() }
})
afterAll(async () => { await db.end() })

const deliver = (event: unknown) => {
  const body = JSON.stringify(event)
  return handleWaffoWebhook(deps, { body, signature: signWaffo(body, keys.privateKey) })
}
const saved = async (userId: string) =>
  (await db.query<{ email: string; source: string; order_id: string; captured_at: Date }>(
    'select email, source, order_id, captured_at from public.buyer_contact_emails where user_id = $1', [userId])).rows
const record = (userId: string, email: string, at: string, renewal = false) =>
  serviceClient().rpc('record_buyer_contact_email', { p_user_id: userId, p_email: email, p_order_id: 'ORD_test1', p_captured_at: at, p_renewal: renewal })
const loginEmail = async (userId: string) =>
  (await db.query<{ email: string }>('select email from auth.users where id = $1', [userId])).rows[0]?.email

describe('a paid webhook', () => {
  it('grants, saves the email beside the account and leaves the login email alone; a redelivery changes nothing', async () => {
    const userId = await createUser(db)
    const before = await loginEmail(userId)
    const event = orderCompleted({ userId, productId: 'pack_s', buyerEmail: 'typed@example.com' })

    expect((await deliver(event)).body).toMatchObject({ outcome: 'applied' })
    const first = await saved(userId)
    expect(first).toEqual([{ email: 'typed@example.com', source: 'waffo_checkout', order_id: event.data.orderId, captured_at: new Date(event.timestamp) }])
    expect((await deliver(event)).body).toMatchObject({ outcome: 'replayed' })
    expect(await saved(userId)).toEqual(first)
    expect(await loginEmail(userId)).toBe(before)
  })

  it('a malformed address grants and saves nothing', async () => {
    const userId = await createUser(db)
    expect((await deliver(orderCompleted({ userId, productId: 'pack_s', buyerEmail: 'nope' }))).body).toMatchObject({ outcome: 'applied' })
    expect((await profileOf(db, userId)).credits).toBeGreaterThan(0)
    expect(await saved(userId)).toEqual([])
  })
})

describe('which email is kept', () => {
  it('the newest payment wins; an older redelivery and a renewal never replace it', async () => {
    const userId = await createUser(db)
    expect((await record(userId, 'renewal@example.com', '2026-12-01T00:00:00Z', true)).data).toBe(true)
    expect((await record(userId, 'second@example.com', '2026-12-03T00:00:00Z')).data).toBe(true)
    expect((await record(userId, 'old@example.com', '2026-12-02T00:00:00Z')).data).toBe(false)
    expect((await record(userId, 'renewal@example.com', '2026-12-05T00:00:00Z', true)).data).toBe(false)
    expect((await saved(userId)).map((r) => r.email)).toEqual(['second@example.com'])
  })

  it('pre-fills a phone account with it', async () => {
    const userId = await createUser(db)
    await record(userId, 'saved@example.com', '2026-12-03T00:00:00Z')
    expect(await buyerPrefillEmail(serviceSupabase(), { id: userId, email: null })).toBe('saved@example.com')
  })

  it('an unknown account writes nothing; a deleted account takes the row with it', async () => {
    expect((await record('00000000-0000-4000-8000-00000000dead', 'x@example.com', '2026-12-03T00:00:00Z')).data).toBe(false)
    const userId = await createUser(db)
    await record(userId, 'gone@example.com', '2026-12-03T00:00:00Z')
    await db.query('delete from auth.users where id = $1', [userId])
    expect(await saved(userId)).toEqual([])
  })

  it('refuses a value that is no address', async () => {
    const userId = await createUser(db)
    expect((await record(userId, 'a b@example.com', '2026-12-03T00:00:00Z')).error).not.toBeNull()
  })
})

describe('the admin', () => {
  it('reads it through the shared identity loader, with the server key', async () => {
    const userId = await createUser(db)
    expect((await loadUserIdentity(serviceSupabase(), userId, { contacts: false })).contactEmail).toBeNull()
    await record(userId, 'admin-view@example.com', '2026-12-03T00:00:00Z')
    expect((await loadUserIdentity(serviceSupabase(), userId, { contacts: false })).contactEmail).toBe('admin-view@example.com')
  })
})

describe('permissions', () => {
  it('clients can neither call the function nor read the table; the server only reads it', async () => {
    const userId = await createUser(db)
    const anon = anonClient()
    expect((await anon.select('buyer_contact_emails')).ok).toBe(false)
    expect((await anon.rpc('record_buyer_contact_email', { p_user_id: userId, p_email: 'x@example.com', p_order_id: 'ORD_1', p_captured_at: null })).error).not.toBeNull()
    for (const role of ['anon', 'authenticated']) {
      const { rows } = await db.query<{ table_rights: boolean; can_call: boolean }>(
        `select has_table_privilege($1, 'public.buyer_contact_emails', 'select,insert,update,delete') as table_rights,
                has_function_privilege($1, 'public.record_buyer_contact_email(uuid,text,text,timestamptz,boolean)', 'execute') as can_call`, [role])
      expect(rows[0]).toEqual({ table_rights: false, can_call: false })
    }
    const { rows } = await db.query<{ reads: boolean; writes: boolean }>(
      `select has_table_privilege('service_role', 'public.buyer_contact_emails', 'select') as reads,
              has_table_privilege('service_role', 'public.buyer_contact_emails', 'insert,update,delete') as writes`)
    expect(rows[0]).toEqual({ reads: true, writes: false })
  })
})
