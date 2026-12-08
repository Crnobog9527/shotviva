import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { row } from './affiliate-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner, refused } from './partner-promo-fixtures'

// 已划给成员的推广积分退回企业推广池 (migration 2058, the Owner 2026-12-08): members' leftover
// promotion shares from the old per-member allocation go back to the org pool through the
// reclaim ledger, once per org, only when the reviewed org total still holds. Fake data.
let db: Client
let actor: string
beforeAll(async () => { db = await connectAdmin() })
afterAll(async () => { await db.end() })
beforeEach(async () => { await db.query('begin'); actor = await adminActor(db) })
afterEach(async () => { await db.query('rollback') })

// A partner org with a 1000-credit promotion pool and two members holding 300 and 50 of it (the
// old allocation, still callable).
async function heldOrg() {
  const m = await months(db)
  const { orgId, owner } = await partner(db, actor)
  await db.query('select admin_partner_promo_topup($1,$2)', [actor, { org_id: orgId, recipient: owner, period: m.current, credits: 1000, reason: 't', request_key: randomUUID() }])
  const { invite_token } = await row(db, 'select invite_token from orgs where id=$1', [orgId])
  const [ann, bob] = [await createUser(db), await createUser(db)]
  for (const u of [ann, bob]) await db.query('select org_join($1,$2)', [u, invite_token])
  await db.query('select org_allocate_promo($1,$2,300,$3)', [owner, ann, randomUUID()])
  await db.query('select org_allocate_promo($1,$2,50,$3)', [owner, bob, randomUUID()])
  return { orgId, owner, ann, bob }
}

const preview = async (orgId: string) =>
  (await db.query('select user_id, held, free, back from admin_org_promo_held($1) where org_id=$2 order by held desc', [actor, orgId])).rows
const giveBack = (orgId: string, expected: number, who = actor) =>
  row(db, 'select admin_org_promo_return_held($1,$2,$3) r', [who, orgId, expected]).then((x) => x.r)
const pool = async (orgId: string) => (await row(db, 'select promo_pool_credits::int n from orgs where id=$1', [orgId])).n as number
const seat = (orgId: string, user: string) =>
  row(db, 'select m.held_promo_credits held, p.free_credits free from org_members m join profiles p on p.id=m.user_id where m.org_id=$1 and m.user_id=$2', [orgId, user])

describe('returning held promotion credits to the shared pool', () => {
  it('previews per member, gives back exactly that through the ledger, once', async () => {
    const { orgId, ann, bob } = await heldOrg()
    const annFree = (await seat(orgId, ann)).free as number
    expect(await preview(orgId)).toEqual([
      { user_id: ann, held: 300, free: annFree, back: 300 },
      { user_id: bob, held: 50, free: expect.any(Number), back: 50 },
    ])
    expect(await pool(orgId)).toBe(650)

    expect(await giveBack(orgId, 350)).toMatchObject({ applied: true, total: 350, promo_pool_credits: 1000 })
    expect(await pool(orgId)).toBe(1000)
    expect(await seat(orgId, ann)).toEqual({ held: 0, free: annFree - 300 })
    expect(await row(db, "select count(*)::int n, sum(delta)::int s from org_credit_ledger where org_id=$1 and kind='promo_reclaim'", [orgId])).toEqual({ n: 2, s: 350 })
    expect(await row(db, "select kind, delta from credit_ledger where user_id=$1 and kind='org_promo_reclaim'", [ann])).toEqual({ kind: 'org_promo_reclaim', delta: -300 })
    expect(await row(db, "select count(*)::int n from admin_audit_log where action='org_promo_return_held' and target_id=$1", [orgId])).toEqual({ n: 1 })
    // A reclaim is not a draw: this month's use of the shared pool is unchanged.
    expect(await row(db, 'select count(*)::int n from org_promo_draws where org_id=$1', [orgId])).toEqual({ n: 0 })

    // A rerun (or a retry after a lost answer) writes nothing; the dry run no longer lists the org.
    expect(await giveBack(orgId, 350)).toEqual({ applied: false, reason: 'already', total: 350 })
    expect(await pool(orgId)).toBe(1000)
    expect(await preview(orgId)).toEqual([])
  })

  it('writes nothing when the reviewed total no longer holds', async () => {
    const { orgId, bob } = await heldOrg()
    expect(await giveBack(orgId, 340)).toEqual({ applied: false, reason: 'changed', total: 350 })
    expect(await pool(orgId)).toBe(650)
    expect((await seat(orgId, bob)).held).toBe(50)
    expect(await row(db, "select count(*)::int n from admin_audit_log where action='org_promo_return_held'")).toEqual({ n: 0 })
  })

  it('gives back no more than the member still has, and clears the share either way', async () => {
    const { orgId, bob } = await heldOrg()
    // Bob spent part of his balance: his share (50) is now above what he has (20).
    await db.query('update profiles set free_credits=20 where id=$1', [bob])
    expect((await preview(orgId)).find((r) => r.user_id === bob)).toMatchObject({ held: 50, free: 20, back: 20 })
    expect(await giveBack(orgId, 320)).toMatchObject({ applied: true, total: 320 })
    expect(await seat(orgId, bob)).toEqual({ held: 0, free: 0 })
    expect(await pool(orgId)).toBe(970)
  })

  it('lets a past month expire instead of returning it', async () => {
    const { orgId, ann } = await heldOrg()
    await db.query("update orgs set promo_expires_at=now()-interval '1 second' where id=$1", [orgId])
    expect(await giveBack(orgId, 350)).toEqual({ applied: false, reason: 'changed', total: 0 })
    expect(await pool(orgId)).toBe(0)
    expect((await seat(orgId, ann)).held).toBe(0)
    expect(await giveBack(orgId, 0)).toMatchObject({ applied: true, total: 0, members: [] })
  })

  it('leaves a suspended org alone: not listed, skipped, members keep their shares', async () => {
    const { orgId, ann } = await heldOrg()
    await db.query("update orgs set status='suspended' where id=$1", [orgId])
    expect(await preview(orgId)).toEqual([])
    expect(await giveBack(orgId, 350)).toEqual({ applied: false, reason: 'skipped', status: 'suspended' })
    expect(await pool(orgId)).toBe(650)
    expect((await seat(orgId, ann)).held).toBe(300)
    expect(await row(db, "select count(*)::int n from org_credit_ledger where org_id=$1 and kind='promo_reclaim'", [orgId])).toEqual({ n: 0 })
    expect(await row(db, "select count(*)::int n from admin_audit_log where action='org_promo_return_held' and target_id=$1", [orgId])).toEqual({ n: 0 })
  })

  it('is for admins only, through the service role', async () => {
    const { orgId, owner } = await heldOrg()
    await refused(db, () => giveBack(orgId, 350, owner), 'NOT_ADMIN')
    await refused(db, () => db.query('select * from admin_org_promo_held($1)', [owner]), 'NOT_ADMIN')
    await refused(db, () => giveBack(randomUUID(), 0), 'ORG_NOT_FOUND')
    for (const role of ['anon', 'authenticated']) {
      const grants = await row(db, `select has_function_privilege($1,'public.admin_org_promo_return_held(uuid,uuid,bigint)','execute') a,
        has_function_privilege($1,'public.admin_org_promo_held(uuid)','execute') b`, [role])
      expect(grants).toEqual({ a: false, b: false })
    }
  })
})
