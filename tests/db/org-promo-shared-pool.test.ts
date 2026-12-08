import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { row } from './affiliate-fixtures'
import { seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner, refused } from './partner-promo-fixtures'

// 推广积分共享池 + 成员每月用量上限 (ARCHITECTURE §6.5, migrations 2055–2057, the Owner 2026-12-08):
// every active member of an active org (owner included) spends straight from the org's promotion
// pool, within an optional monthly cap; paid credits still need the owner's allocation. Fake data.
let db: Client
let actor: string
let m: Awaited<ReturnType<typeof months>>
beforeAll(async () => { db = await connectAdmin() })
afterAll(async () => { await db.end() })

const topup = (c: Client, orgId: string, owner: string, credits: number, period: string) =>
  c.query('select admin_partner_promo_topup($1,$2)', [actor, { org_id: orgId, recipient: owner, period, credits, reason: 'test', request_key: randomUUID() }])

// A partner org with `promo` promotion credits (and `paid` paid credits) and `staff` members.
async function org(c: Client, promo: number, { paid = 0, staff = 1 } = {}) {
  const p = await partner(c, actor)
  if (promo) await topup(c, p.orgId, p.owner, promo, m.current)
  if (paid) await c.query('select admin_org_grant($1,$2)', [actor, { org_id: p.orgId, kind: 'bank_grant', credits: paid, request_id: 'bank:' + randomUUID() }])
  const { invite_token } = await row(c, 'select invite_token from orgs where id=$1', [p.orgId])
  const members: string[] = []
  for (let i = 0; i < staff; i++) {
    const user = await createUser(c)
    await c.query('select org_join($1,$2)', [user, invite_token])
    members.push(user)
  }
  return { ...p, staff: members }
}

const pool = async (c: Client, orgId: string) => (await row(c, 'select promo_pool_credits::int n from orgs where id=$1', [orgId])).n as number
const held = async (c: Client, user: string) => (await row(c, "select held_promo_credits n from org_members where user_id=$1 and status='active'", [user])).n as number
const room = (c: Client, user: string) => row(c, 'select usable::int, available::int, promo_limit, cap_left::int, used::int from org_seat_promo($1)', [user])
const setLimit = (c: Client, owner: string, members: string[], limit: number | null | 'default', id: string = randomUUID()) =>
  row(c, 'select org_set_promo_limit($1,$2,$3) r', [owner, { members, limit }, id]).then((x) => x.r)
const setDefault = (c: Client, owner: string, limit: number | null, id: string = randomUUID()) =>
  row(c, 'select org_set_default_promo_limit($1,$2,$3) r', [owner, { limit }, id]).then((x) => x.r)

// A generation of the seeded template (1K 10 credits, the promotion pool; 2K 20, the paid pool).
const PRICE = { '1k': 10, '2k': 20 } as const
async function generate(c: Client, template: string, user: string, tier: keyof typeof PRICE = '1k', options: object = {}) {
  const job = randomUUID()
  const r = await row(c, "select credit_pool, visibility from reserve_credits($1,$2,'image',$3,$4,'web',$5)",
    [job, user, template, PRICE[tier], { resolution: tier, attempt_id: randomUUID(), ...options }])
  return { job, ...r } as { job: string; credit_pool: string; visibility: string }
}

describe('shared promotion pool (one transaction per test, rolled back)', () => {
  let template: string
  beforeEach(async () => {
    await db.query('begin')
    actor = await adminActor(db)
    m = await months(db)
    template = await seedTemplate(db, { credits: { '1k': 10, '2k': 20, '3k': 30 } })
  })
  afterEach(async () => { await db.query('rollback') })

  it('lets every member, owner included, spend the pool without any hand-out; nothing stays with them', async () => {
    const { orgId, owner, staff: [ann, bob] } = await org(db, 100, { staff: 2 })
    const first = await generate(db, template, ann)
    expect(first).toMatchObject({ credit_pool: 'free' })
    // An org work of the promotion pool, as before: private, never in the public gallery.
    expect(await row(db, 'select org_id, visibility, gallery_excluded from generation_jobs where id=$1', [first.job]))
      .toEqual({ org_id: orgId, visibility: 'private', gallery_excluded: true })
    expect(await generate(db, template, bob)).toMatchObject({ credit_pool: 'free' })
    expect(await generate(db, template, owner)).toMatchObject({ credit_pool: 'free' })
    expect(await pool(db, orgId)).toBe(70)
    for (const user of [ann, bob, owner]) {
      expect(await held(db, user)).toBe(0)
      expect(await room(db, user)).toEqual({ usable: 70, available: 70, promo_limit: null, cap_left: null, used: 10 })
    }
    // Each draw is on the org's ledger under a key of its job; the job is an org work.
    const draws = await db.query("select request_id from org_credit_ledger where org_id=$1 and kind='promo_allocate' order by created_at", [orgId])
    expect(draws.rows).toHaveLength(3)
    for (const d of draws.rows) expect(d.request_id).toMatch(/^org_promo_draw:job:[0-9a-f-]+:reserve$/)
    expect((await row(db, 'select count(*)::int n from generation_jobs where org_id=$1', [orgId])).n).toBe(3)
    // Members' own free credits stay frozen and untouched.
    await db.query('update profiles set free_credits=free_credits+500 where id=$1', [ann])
    expect(await generate(db, template, ann)).toMatchObject({ credit_pool: 'free' })
    expect(await pool(db, orgId)).toBe(60)
    expect((await row(db, 'select free_credits from profiles where id=$1', [ann])).free_credits).toBe(500)
  })

  it('still needs the owner to allocate paid credits', async () => {
    const { owner, staff: [ann] } = await org(db, 1000, { paid: 500 })
    await refused(db, () => generate(db, template, ann, '2k'), 'ORG_CREDITS_INSUFFICIENT')
    await db.query('select org_allocate($1,$2,20,$3)', [owner, ann, randomUUID()])
    expect(await generate(db, template, ann, '2k')).toMatchObject({ credit_pool: 'paid', visibility: 'private' })
    // With both kinds available the member picks the pool for the job.
    await db.query('select org_allocate($1,$2,20,$3)', [owner, ann, randomUUID()])
    expect(await generate(db, template, ann, '1k', { pool_choice: 'paid' })).toMatchObject({ credit_pool: 'paid' })
    expect(await generate(db, template, ann, '2k', { pool_choice: 'promo' })).toMatchObject({ credit_pool: 'free' })
  })

  it('refuses a job over the monthly cap before charging, saying what is left; the pool running dry is the org being short', async () => {
    const { orgId, owner, staff: [ann, bob] } = await org(db, 100, { staff: 2 })
    expect(await setLimit(db, owner, [ann], 15)).toEqual({ applied: true, members: 1 })
    expect(await generate(db, template, ann)).toMatchObject({ credit_pool: 'free' })
    expect(await room(db, ann)).toEqual({ usable: 5, available: 90, promo_limit: 15, cap_left: 5, used: 10 })
    await db.query('savepoint cap')
    const error = await generate(db, template, ann).catch((e: { message: string; detail?: string }) => e)
    await db.query('rollback to savepoint cap')
    expect(error).toMatchObject({ message: 'ORG_PROMO_LIMIT', detail: '5' })
    expect(await pool(db, orgId)).toBe(90) // nothing charged
    // Bob has no cap: the rest of the pool is his to spend, then the org is short.
    for (let i = 0; i < 9; i++) await generate(db, template, bob)
    expect(await pool(db, orgId)).toBe(0)
    await refused(db, () => generate(db, template, bob), 'ORG_CREDITS_INSUFFICIENT')
    await setLimit(db, owner, [ann], null)
    await refused(db, () => generate(db, template, ann), 'ORG_CREDITS_INSUFFICIENT')
  })

  it('applies the org default cap to members without their own, later joiners too; personal values win until reset', async () => {
    const { orgId, owner, staff: [ann, bob] } = await org(db, 1000, { staff: 2 })
    expect(await setDefault(db, owner, 10)).toEqual({ applied: true, default_promo_limit: 10 })
    await setLimit(db, owner, [bob], 30)
    const carl = await createUser(db)
    await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [carl, orgId])
    expect((await room(db, ann)).promo_limit).toBe(10)
    expect((await room(db, carl)).promo_limit).toBe(10)
    expect((await room(db, bob)).promo_limit).toBe(30)
    await generate(db, template, carl)
    await refused(db, () => generate(db, template, carl), 'ORG_PROMO_LIMIT')
    await generate(db, template, bob)
    await generate(db, template, bob)
    expect(await setLimit(db, owner, [bob], 'default')).toEqual({ applied: true, members: 1 })
    await refused(db, () => generate(db, template, bob), 'ORG_PROMO_LIMIT') // 20 used, default 10
    // A personal "no cap" beats a default cap.
    await setLimit(db, owner, [carl], null)
    expect(await generate(db, template, carl)).toMatchObject({ credit_pool: 'free' })
    expect(await row(db, 'select * from org_member_promo_usage($1,$2) where member_user_id=$3', [owner, orgId, carl]))
      .toMatchObject({ promo_limit: null, is_custom: true, used: '20' })
    expect(await setDefault(db, owner, null)).toEqual({ applied: true, default_promo_limit: null })
    expect((await room(db, ann)).promo_limit).toBeNull()
  })

  it('a failed job gives its usage back and its credits back to the shared pool', async () => {
    const { orgId, owner, staff: [ann] } = await org(db, 100)
    await setLimit(db, owner, [ann], 10)
    const { job } = await generate(db, template, ann)
    await refused(db, () => generate(db, template, ann), 'ORG_PROMO_LIMIT')
    await db.query("select refund_job($1,'TEST_FAILED')", [job])
    expect(await room(db, ann)).toMatchObject({ used: 0, cap_left: 10 })
    expect(await held(db, ann)).toBe(0)
    // Queued back to the pool, settled under the org lock by the next reserve of the org.
    expect((await row(db, "select coalesce(sum(credits),0)::int n from org_pool_returns where org_id=$1 and pool='promo' and settled_at is null", [orgId])).n).toBe(10)
    expect(await generate(db, template, ann)).toMatchObject({ credit_pool: 'free' })
    expect(await pool(db, orgId)).toBe(90)
    expect((await row(db, 'select free_credits from profiles where id=$1', [ann])).free_credits).toBe(0)
  })

  it('counts the cap per promotion month: last month’s use does not count', async () => {
    const { owner, staff: [ann] } = await org(db, 100)
    await setLimit(db, owner, [ann], 10)
    await generate(db, template, ann)
    await refused(db, () => generate(db, template, ann), 'ORG_PROMO_LIMIT')
    // The same draws, booked under last month.
    await db.query('update org_promo_draws set period=$2 where user_id=$1', [ann, m.previous])
    expect(await room(db, ann)).toMatchObject({ used: 0, cap_left: 10 })
    expect(await generate(db, template, ann)).toMatchObject({ credit_pool: 'free' })
  })

  it('leaves a suspended org as it was: only what members hold, no shared pool, no cap', async () => {
    const { orgId, owner, staff: [ann, bob] } = await org(db, 100, { staff: 2 })
    await setLimit(db, owner, [ann], 0)
    await db.query('select org_allocate_promo($1,$2,10,$3)', [owner, ann, randomUUID()])
    await db.query("update orgs set status='suspended' where id=$1", [orgId])
    expect(await generate(db, template, ann)).toMatchObject({ credit_pool: 'free' }) // her share, cap or not
    await refused(db, () => generate(db, template, bob), 'CREDITS_INSUFFICIENT')
    expect(await pool(db, orgId)).toBe(90)
    expect((await db.query('select * from org_seat_promo($1)', [bob])).rows).toEqual([])
    await refused(db, () => setLimit(db, owner, [ann], 5), 'ORG_SUSPENDED')
  })

  it('spends what a member already holds from earlier hand-outs first, then the pool', async () => {
    const { orgId, owner, staff: [ann] } = await org(db, 100)
    await db.query('select org_allocate_promo($1,$2,5,$3)', [owner, ann, randomUUID()])
    expect(await room(db, ann)).toMatchObject({ usable: 100, available: 100 })
    await generate(db, template, ann)
    expect(await held(db, ann)).toBe(0)
    expect(await pool(db, orgId)).toBe(90) // 95 after the hand-out, 5 more for the job
    expect(await room(db, ann)).toMatchObject({ used: 10 })
  })

  it('lets only the owner set caps, once per request id, members of their org only', async () => {
    const { orgId, owner, staff: [ann] } = await org(db, 100)
    const id = randomUUID()
    expect(await setLimit(db, owner, [ann], 50, id)).toEqual({ applied: true, members: 1 })
    expect(await setLimit(db, owner, [ann], 50, id)).toEqual({ applied: false, members: 0 })
    await refused(db, () => setLimit(db, ann, [ann], 999), 'NOT_ORG_OWNER')
    await refused(db, () => setDefault(db, ann, 999), 'NOT_ORG_OWNER')
    const other = await org(db, 0)
    await refused(db, () => setLimit(db, owner, [other.staff[0]!], 5), 'ORG_MEMBER_NOT_FOUND')
    for (const bad of [-1, 1.5, '7', 1_000_000_001]) await refused(db, () => setLimit(db, owner, [ann], bad as never), 'INVALID_INPUT')
    await refused(db, () => setDefault(db, owner, 'default' as never), 'INVALID_INPUT')
    expect(await row(db, 'select promo_limit, promo_limit_custom from org_members where user_id=$1', [ann])).toEqual({ promo_limit: 50, promo_limit_custom: true })
    // A member reads only their own row; a stranger nothing.
    expect((await db.query('select member_user_id from org_member_promo_usage($1,$2)', [ann, orgId])).rows).toEqual([{ member_user_id: ann }])
    expect((await db.query('select member_user_id from org_member_promo_usage($1,$2)', [owner, orgId])).rows).toHaveLength(2)
    await refused(db, () => db.query('select * from org_member_promo_usage($1,$2)', [other.owner, orgId]), 'NOT_ORG_MEMBER')
    // Rejoining starts over on the org default.
    await db.query('select org_remove_member($1,$2,$3)', [owner, ann, randomUUID()])
    await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [ann, orgId])
    expect(await row(db, 'select promo_limit, promo_limit_custom from org_members where user_id=$1', [ann])).toEqual({ promo_limit: null, promo_limit_custom: false })
  })

  it('no longer hands out the promotion allowance when credits arrive', async () => {
    const { orgId, owner, staff: [ann] } = await org(db, 0)
    await db.query('select org_set_promo_allowance($1,$2,2000)', [owner, ann])
    await topup(db, orgId, owner, 3000, m.current)
    expect(await held(db, ann)).toBe(0)
    expect(await pool(db, orgId)).toBe(3000)
  })
})

// Concurrent reserves on separate connections (committed data, fake accounts): the org row lock
// serializes them, so neither the pool nor a cap is overspent. A plain org (no partner mark, no
// global setting changed) whose promotion pool is set directly, so other test files that count
// partners or grants are not affected by what this leaves behind.
describe('shared promotion pool under concurrent reserves', () => {
  let clients: Client[] = []
  let template: string
  let admin: string
  beforeAll(async () => {
    admin = await createUser(db)
    await db.query("update profiles set role='admin' where id=$1", [admin])
    template = await seedTemplate(db, { credits: { '1k': 10, '2k': 20, '3k': 30 } })
    clients = await Promise.all(Array.from({ length: 6 }, () => connectAdmin()))
  })
  afterAll(async () => { await Promise.all(clients.map((c) => c.end())) })

  async function plainOrg(promo: number, staff: number) {
    const owner = await createUser(db)
    const orgId = (await row(db, 'select admin_org_create($1,$2) as id', [admin, { owner_user_id: owner, name: 'Race ' + owner.slice(0, 8) }])).id as string
    await db.query("update orgs set promo_pool_credits=$2, promo_expires_at=date_trunc('month', now()) + interval '1 month' where id=$1", [orgId, promo])
    const members: string[] = []
    for (let i = 0; i < staff; i++) {
      const user = await createUser(db)
      await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [user, orgId])
      members.push(user)
    }
    return { orgId, owner, staff: members }
  }

  const race = (users: string[]) => Promise.allSettled(users.map((user, i) => generate(clients[i]!, template, user)))
  const failures = (results: PromiseSettledResult<unknown>[]) =>
    results.flatMap((r) => (r.status === 'rejected' ? [(r.reason as Error).message] : []))

  it('different members never overspend the pool', async () => {
    const { orgId, staff } = await plainOrg(30, 6)
    const results = await race(staff)
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3)
    expect(failures(results)).toEqual(['ORG_CREDITS_INSUFFICIENT', 'ORG_CREDITS_INSUFFICIENT', 'ORG_CREDITS_INSUFFICIENT'])
    expect(await pool(db, orgId)).toBe(0)
    expect((await row(db, 'select coalesce(sum(drawn),0)::int n from org_promo_draws where org_id=$1', [orgId])).n).toBe(30)
  })

  it('one member never overspends their cap', async () => {
    const { orgId, owner, staff: [ann] } = await plainOrg(1000, 1)
    await setLimit(db, owner, [ann!], 30)
    const results = await race(Array.from({ length: 6 }, () => ann!))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3)
    expect(failures(results)).toEqual(['ORG_PROMO_LIMIT', 'ORG_PROMO_LIMIT', 'ORG_PROMO_LIMIT'])
    expect(await pool(db, orgId)).toBe(970)
    expect(await room(db, ann!)).toMatchObject({ used: 30, cap_left: 0 })
  })
})
