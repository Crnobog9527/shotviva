import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'

import { row } from './affiliate-fixtures'
import { seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner, refused } from './partner-promo-fixtures'
import { payment } from './support-fixtures'

// 解锁原图 (Owner 2026-11-29, ARCHITECTURE §6.2, migration 2044): a free work's owner pays the
// work's own credits_cost in paid credits, once, and the same picture is unlocked: clean, may be
// private. An org seat pays from the org's paid share (2034 when the workspace is off).
let db: Client
let actor: string
let template: string
let m: Awaited<ReturnType<typeof months>>
const PRICE = { '1k': 10, '2k': 20, '4k': 30 } as const
type Tier = keyof typeof PRICE
beforeAll(async () => { db = await connectAdmin() })
beforeEach(async () => {
  await db.query('begin')
  actor = await adminActor(db)
  m = await months(db)
  template = await seedTemplate(db, { visibleIn: ['web'], credits: { '1k': PRICE['1k'], '2k': PRICE['2k'], '3k': PRICE['4k'] } })
})
afterEach(async () => { await db.query('rollback') })
afterAll(async () => { await db.end() })

// A finished free work, reserved through the real reserve_credits (1K without a choice: the free pool),
// then given the tier's price as if made at that tier.
async function freeWork(user: string, tier: Tier = '1k') {
  const id = randomUUID()
  await db.query("select reserve_credits($1,$2,'image',$3,$4,'web',$5)", [id, user, template, PRICE['1k'], { resolution: '1k', attempt_id: randomUUID() }])
  await db.query("update generation_jobs set status='succeeded', output_key='t2044/' || id, finished_at=now(), credits_cost=$2 where id=$1", [id, PRICE[tier]])
  return id
}
const unlock = (user: string, job: string) => row(db, 'select unlock_work($1,$2) r', [user, job]).then((r) => r.r as { applied: boolean; credits: number })
const balances = (user: string) => row(db, 'select credits, free_credits from profiles where id=$1', [user])
const job = (id: string) => row(db, 'select credit_pool, unlocked_at is not null unlocked, unlock_credits, visibility from generation_jobs where id=$1', [id])
const ledger = (user: string) => row(db, "select count(*)::int n, coalesce(sum(delta), 0)::int total from credit_ledger where user_id=$1 and kind='unlock'", [user])

// A partner org with both pools filled and one member holding `paid` org credits.
async function member(paid: number, own: { credits?: number } = {}) {
  const { orgId, owner } = await partner(db, actor)
  await db.query('select admin_partner_promo_topup($1,$2)', [actor, { org_id: orgId, recipient: owner, period: m.current, credits: 5000, reason: 't', request_key: randomUUID() }])
  await db.query('select admin_org_grant($1,$2)', [actor, { org_id: orgId, kind: 'bank_grant', credits: 5000, request_id: 'bank:' + randomUUID() }])
  const staff = await createUser(db, { credits: own.credits ?? 0 })
  await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [staff, orgId])
  if (paid) await db.query('select org_allocate($1,$2,$3,$4)', [owner, staff, paid, randomUUID()])
  await db.query('select org_allocate_promo($1,$2,$3,$4)', [owner, staff, 100, randomUUID()])
  return { orgId, staff }
}

it.each(['1k', '2k', '4k'] as const)('unlocks a personal %s free work for its own price in paid credits, once', async (tier) => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const work = await freeWork(user, tier)
  expect(await unlock(user, work)).toMatchObject({ applied: true, credits: PRICE[tier] })
  expect(await job(work)).toEqual({ credit_pool: 'free', unlocked: true, unlock_credits: PRICE[tier], visibility: 'public' })
  expect(await balances(user)).toMatchObject({ credits: 100 - PRICE[tier], free_credits: 90 })
  // Again: nothing more charged.
  expect(await unlock(user, work)).toMatchObject({ applied: false, credits: PRICE[tier] })
  expect(await ledger(user)).toEqual({ n: 1, total: -PRICE[tier] })
})

it('uses the price the work was made at, not the template’s price today', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const work = await freeWork(user)
  await db.query(`update templates set credits_cost = '{"1k": 99, "2k": 99, "4k": 99}'::jsonb where id=$1`, [template])
  expect(await unlock(user, work)).toMatchObject({ credits: PRICE['1k'] })
})

it('refuses without enough paid credits, never spending free ones, and changes nothing', async () => {
  const user = await createUser(db, { credits: 5, freeCredits: 500 })
  const work = await freeWork(user)
  await refused(db, () => unlock(user, work), 'CREDITS_INSUFFICIENT')
  expect(await job(work)).toMatchObject({ unlocked: false })
  expect(await balances(user)).toMatchObject({ credits: 5, free_credits: 490 })
})

it('answers NOT_FOUND for a paid work, someone else’s, a deleted or unfinished one', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const other = await createUser(db, { credits: 100 })
  const paid = randomUUID()
  await db.query("select reserve_credits($1,$2,'image',$3,$4,'web',$5)", [paid, user, template, PRICE['2k'], { resolution: '2k', attempt_id: randomUUID() }])
  await db.query("update generation_jobs set status='succeeded', output_key='t2044/p', finished_at=now() where id=$1", [paid])
  const running = randomUUID()
  await db.query("select reserve_credits($1,$2,'image',$3,$4,'web',$5)", [running, user, template, PRICE['1k'], { resolution: '1k', attempt_id: randomUUID() }])
  const gone = await freeWork(user)
  await db.query('update generation_jobs set deleted_at=now() where id=$1', [gone])
  const mine = await freeWork(user)
  for (const [who, id] of [[user, paid], [user, running], [user, gone], [other, mine], [user, randomUUID()]] as const) {
    await refused(db, () => unlock(who, id), 'NOT_FOUND')
  }
  expect(await ledger(user)).toEqual({ n: 0, total: 0 })
})

it('lets an unlocked free work be private, and only then', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const work = await freeWork(user)
  await refused(db, () => db.query("select set_job_visibility($1,$2,'private')", [work, user]), 'FREE_WORK_PUBLIC')
  await unlock(user, work)
  await db.query("select set_job_visibility($1,$2,'private')", [work, user])
  expect(await job(work)).toMatchObject({ visibility: 'private' })
})

it('charges an org work’s unlock to the org’s paid share, never the seat’s own credits', async () => {
  const { orgId, staff } = await member(100, { credits: 7 })
  const work = await freeWork(staff)
  expect(await row(db, 'select org_id from generation_jobs where id=$1', [work])).toEqual({ org_id: orgId })
  expect(await unlock(staff, work)).toMatchObject({ applied: true })
  expect(await row(db, 'select held_credits from org_members where org_id=$1 and user_id=$2', [orgId, staff])).toEqual({ held_credits: 90 })
  expect(await row(db, 'select drawn from org_held_draws where debit_key=$1', ['unlock:' + work])).toEqual({ drawn: 10 })
  expect(await balances(staff)).toMatchObject({ credits: 97 })
  const short = await member(5, { credits: 500 })
  const other = await freeWork(short.staff)
  await refused(db, () => unlock(short.staff, other), 'ORG_CREDITS_INSUFFICIENT')
})

it('with the workspace off, still charges an org work to the org’s paid share only', async () => {
  const { orgId, staff } = await member(30, { credits: 50 })
  const work = await freeWork(staff)
  const second = await freeWork(staff)
  await db.query("update orgs set status='suspended' where id=$1", [orgId])
  expect(await unlock(staff, work)).toMatchObject({ applied: true })
  expect(await row(db, 'select held_credits from org_members where org_id=$1 and user_id=$2', [orgId, staff])).toEqual({ held_credits: 20 })
  await db.query('update org_members set held_credits = 5 where org_id=$1 and user_id=$2', [orgId, staff])
  // 50 own paid credits would cover it, but an org work is the org's to pay for.
  await refused(db, () => unlock(staff, second), 'ORG_CREDITS_INSUFFICIENT')
})

it('refuses to unlock a personal work while its owner is a company seat', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const work = await freeWork(user)
  const { orgId, owner } = await partner(db, actor)
  await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [user, orgId])
  await db.query('select admin_org_grant($1,$2)', [actor, { org_id: orgId, kind: 'bank_grant', credits: 500, request_id: 'bank:' + randomUUID() }])
  await db.query('select org_allocate($1,$2,$3,$4)', [owner, user, 100, randomUUID()])
  await refused(db, () => unlock(user, work), 'UNLOCK_UNAVAILABLE')
  expect(await ledger(user)).toEqual({ n: 0, total: 0 })
})

it('refuses a banned account', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const work = await freeWork(user)
  await db.query('update profiles set banned_at = now() where id=$1', [user])
  await refused(db, () => unlock(user, work), 'USER_BANNED')
})

it('counts an unlock as credits used for a refund', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const work = await freeWork(user)
  // Moved back so only what follows the payment counts (one transaction shares one now()).
  await db.query("update credit_ledger set created_at = now() - interval '2 days' where user_id=$1", [user])
  const paymentId = await payment(db, user, { daysAgo: 1 })
  const used = async () => (await row(db, 'select no_credits_used from refund_eligibility($1, now())', [paymentId])).no_credits_used
  expect(await used()).toBe(true)
  await unlock(user, work)
  expect(await used()).toBe(false)
})

it('keeps unlock_work to the server', async () => {
  const fn = 'public.unlock_work(uuid,uuid)'
  expect(await row(db, `select has_function_privilege('service_role',$1,'execute') s, has_function_privilege('authenticated',$1,'execute') u,
    has_function_privilege('anon',$1,'execute') a`, [fn])).toEqual({ s: true, u: false, a: false })
})

// 2045: what the pages read about an unlocked work.
it('shows an unlocked work as unlocked on the share pages, and counts it as paid credits used', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const work = await freeWork(user)
  const stats = async () => Number((await row(db, "select (admin_dashboard_stats(7) -> 'windows' -> 0 ->> 'paid_credits_used')::int n")).n ?? 0)
  const before = await stats()
  await unlock(user, work)
  expect(await stats()).toBe(before + PRICE['1k'])
  const share = (await row(db, 'select create_work_share($1, $2) id', [user, [work]])).id as string
  const read = (await row(db, 'select read_work_share($1) r', [share])).r as { items: { unlocked_at: string | null }[] }
  expect(read.items[0]!.unlocked_at).not.toBeNull()
})

// 2045: an unlocked org work keeps its unlock in the archive once the job itself is gone.
it('copies the unlock into the org work archive when the job is deleted', async () => {
  const { staff } = await member(100)
  const work = await freeWork(staff)
  await unlock(staff, work)
  await db.query('delete from generation_jobs where id=$1', [work])
  expect(await row(db, 'select unlocked_at is not null unlocked from org_work_archive where job_id=$1', [work])).toEqual({ unlocked: true })
})

// 2046: Photos' 「带水印」 filter and its count leave an unlocked work out.
it('stops listing and counting an unlocked work as watermarked', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const [locked, unlocked] = [await freeWork(user), await freeWork(user)]
  await unlock(user, unlocked)
  const listed = await db.query('select id from own_photos_filtered($1, null, true, 10, null, null, null, null, null)', [user])
  expect(listed.rows.map((r: { id: string }) => r.id)).toEqual([locked])
  const counts = await db.query('select coalesce(sum(works), 0)::int works, coalesce(sum(watermarked), 0)::int watermarked from own_photo_categories($1)', [user])
  expect(counts.rows[0]).toEqual({ works: 2, watermarked: 1 })
})

// 2045: an account deletion that archived the work and then stopped, and an unlock after it.
it('copies a later unlock into an archive row that is already there', async () => {
  const { staff } = await member(100)
  const work = await freeWork(staff)
  await db.query('select archive_org_works($1)', [staff])
  expect(await row(db, 'select unlocked_at is not null unlocked from org_work_archive where job_id=$1', [work])).toEqual({ unlocked: false })
  await unlock(staff, work)
  expect(await row(db, 'select unlocked_at is not null unlocked from org_work_archive where job_id=$1', [work])).toEqual({ unlocked: true })
})

// 私密开关 (Owner 2026-11-29, B + 甲): an unlocked work made private leaves the gallery but stays in
// the owner's own share links; a free work that is not unlocked is still refused.
it('keeps a private unlocked work in the owner’s share link, and still refuses a marked one', async () => {
  const user = await createUser(db, { credits: 100, freeCredits: 100 })
  const work = await freeWork(user)
  const marked = await freeWork(user)
  await unlock(user, work)
  await db.query("select set_job_visibility($1,$2,'private')", [work, user])
  await refused(db, () => db.query("select set_job_visibility($1,$2,'private')", [marked, user]), 'FREE_WORK_PUBLIC')
  const share = (await row(db, 'select create_work_share($1, $2) id', [user, [work]])).id as string
  const read = (await row(db, 'select read_work_share($1) r', [share])).r as { items: { id?: string; job_id?: string }[] }
  expect(read.items).toHaveLength(1)
})
