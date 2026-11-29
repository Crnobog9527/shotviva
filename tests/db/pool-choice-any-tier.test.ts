import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'

import { row } from './affiliate-fixtures'
import { seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner, refused } from './partner-promo-fixtures'

// The user picks the pool at any tier (Owner 2026-11-29, ARCHITECTURE §6.1 「扣费规则」, migration
// 2042): a web job that sends pool_choice is paid from that pool only ('paid', or 'free' / the old
// 'promo'), at 1K, 2K or 4K, never the other pool; which pool paid decides the work. Without a
// choice the tier still decides (1996, tier-decides-pool.test.ts).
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
  template = await seedTemplate(db, { visibleIn: ['web', 'partner'], credits: { '1k': PRICE['1k'], '2k': PRICE['2k'], '3k': PRICE['4k'] } })
})
afterEach(async () => { await db.query('rollback') })
afterAll(async () => { await db.end() })

type Job = { credit_pool: string; credits_cost: number; visibility: string; org_id: string | null; resolution: string }
async function generate(user: string, tier: Tier, choice?: string, source = 'web') {
  const inputs = { resolution: tier, attempt_id: randomUUID(), ...(choice ? { pool_choice: choice } : {}) }
  return row(db, `select credit_pool, credits_cost, visibility, org_id, inputs->>'resolution' resolution
    from reserve_credits($1,$2,'image',$3,$4,$5,$6)`, [randomUUID(), user, template, PRICE[tier], source, inputs]) as Promise<Job>
}
const balances = (user: string) => row(db, 'select credits, free_credits from profiles where id=$1', [user])
const jobs = async (user: string) => Number((await row(db, 'select count(*) n from generation_jobs where user_id=$1', [user])).n)

// A partner org with both pools filled and one member holding `paid` and `promo` org credits.
async function member(paid: number, promo: number, own: { credits?: number; free?: number } = {}) {
  const { orgId, owner } = await partner(db, actor)
  await db.query('select admin_partner_promo_topup($1,$2)', [actor, { org_id: orgId, recipient: owner, period: m.current, credits: 5000, reason: 't', request_key: randomUUID() }])
  await db.query('select admin_org_grant($1,$2)', [actor, { org_id: orgId, kind: 'bank_grant', credits: 5000, request_id: 'bank:' + randomUUID() }])
  const staff = await createUser(db, { credits: own.credits ?? 0, freeCredits: own.free ?? 0 })
  await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [staff, orgId])
  if (paid) await db.query('select org_allocate($1,$2,$3,$4)', [owner, staff, paid, randomUUID()])
  if (promo) await db.query('select org_allocate_promo($1,$2,$3,$4)', [owner, staff, promo, randomUUID()])
  return { orgId, staff }
}
const shares = (orgId: string, user: string) =>
  row(db, 'select held_credits, held_promo_credits from org_members where org_id=$1 and user_id=$2', [orgId, user])

it.each(['2k', '4k'] as const)('makes a personal %s free work from free credits when asked, leaving paid credits alone', async (tier) => {
  const user = await createUser(db, { credits: 500, freeCredits: PRICE[tier] })
  expect(await generate(user, tier, 'free')).toEqual({ credit_pool: 'free', credits_cost: PRICE[tier], visibility: 'public', org_id: null, resolution: tier })
  expect(await balances(user)).toMatchObject({ credits: 500, free_credits: 0 })
  // Free credits now short: refused, never charged to the 500 paid credits.
  await refused(db, () => generate(user, tier, 'free'), 'CREDITS_INSUFFICIENT')
  expect(await balances(user)).toMatchObject({ credits: 500, free_credits: 0 })
  expect(await jobs(user)).toBe(1)
})

it('makes a personal 1K paid work from paid credits when asked, leaving free credits alone', async () => {
  const user = await createUser(db, { credits: PRICE['1k'], freeCredits: 500 })
  expect(await generate(user, '1k', 'paid')).toEqual({ credit_pool: 'paid', credits_cost: 10, visibility: 'private', org_id: null, resolution: '1k' })
  expect(await balances(user)).toMatchObject({ credits: 0, free_credits: 500 })
  await refused(db, () => generate(user, '1k', 'paid'), 'CREDITS_INSUFFICIENT')
  expect(await balances(user)).toMatchObject({ credits: 0, free_credits: 500 })
})

it('takes the old value promo as the free pool', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 500 })
  expect(await generate(user, '4k', 'promo')).toMatchObject({ credit_pool: 'free' })
  expect(await balances(user)).toMatchObject({ credits: 500, free_credits: 470 })
})

it('keeps the tier rule when no choice is sent, and refuses a malformed one', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 500 })
  expect(await generate(user, '1k')).toMatchObject({ credit_pool: 'free' })
  expect(await generate(user, '2k')).toMatchObject({ credit_pool: 'paid' })
  await refused(db, () => generate(user, '2k', 'gift'), 'INVALID_INPUT')
  expect(await balances(user)).toMatchObject({ credits: 480, free_credits: 490 })
})

it('pays an active member’s chosen pool from the org’s share at any tier, as an org work', async () => {
  const { orgId, staff } = await member(100, 100, { credits: 7, free: 9 })
  expect(await generate(staff, '4k', 'free')).toMatchObject({ credit_pool: 'free', org_id: orgId, visibility: 'private' })
  expect(await generate(staff, '1k', 'paid')).toMatchObject({ credit_pool: 'paid', org_id: orgId })
  expect(await shares(orgId, staff)).toEqual({ held_credits: 90, held_promo_credits: 70 })
  expect(await balances(staff)).toMatchObject({ credits: 97, free_credits: 79 }) // own 7 and 9 untouched
})

it('refuses a member’s choice when that share is short, never the other share or their own credits', async () => {
  const { orgId, staff } = await member(500, 5, { credits: 500, free: 500 })
  await refused(db, () => generate(staff, '2k', 'free'), 'ORG_CREDITS_INSUFFICIENT')
  const promoOnly = await member(0, 500, { credits: 500 })
  await refused(db, () => generate(promoOnly.staff, '1k', 'paid'), 'ORG_CREDITS_INSUFFICIENT')
  expect(await jobs(staff) + await jobs(promoOnly.staff)).toBe(0)
  expect(await shares(orgId, staff)).toEqual({ held_credits: 500, held_promo_credits: 5 })
})

it('with the workspace off, pays the chosen pool from the org’s share when it covers, else the member’s own', async () => {
  const { orgId, staff } = await member(100, 5, { credits: 50, free: 50 })
  await db.query("update orgs set status='suspended' where id=$1", [orgId])
  expect(await generate(staff, '1k', 'paid')).toMatchObject({ credit_pool: 'paid', org_id: orgId })
  // The promotion share (5) cannot cover a 2K (20): the member's own free credits pay it all.
  expect(await generate(staff, '2k', 'free')).toMatchObject({ credit_pool: 'free', org_id: null })
  expect(await shares(orgId, staff)).toEqual({ held_credits: 90, held_promo_credits: 5 })
  expect(await balances(staff)).toMatchObject({ credits: 140, free_credits: 35 })
  // Own free credits (30 after the share) pay one more 4K; then nothing covers another.
  expect(await generate(staff, '4k', 'free')).toMatchObject({ credit_pool: 'free', org_id: null })
  await refused(db, () => generate(staff, '4k', 'free'), 'CREDITS_INSUFFICIENT')
})

it('refuses a member’s free choice once the promotion month is over, never the paid share', async () => {
  const { orgId, staff } = await member(100, 100)
  await db.query("update orgs set promo_expires_at = now() - interval '1 minute' where id=$1", [orgId])
  await refused(db, () => generate(staff, '1k', 'free'), 'ORG_CREDITS_INSUFFICIENT')
  expect(await generate(staff, '1k', 'paid')).toMatchObject({ credit_pool: 'paid', org_id: orgId })
  expect(await shares(orgId, staff)).toEqual({ held_credits: 90, held_promo_credits: 100 })
})

it('with the workspace off, pays a paid choice from the member’s own credits when the org’s paid share is short', async () => {
  const { orgId, staff } = await member(5, 0, { credits: 50 })
  await db.query("update orgs set status='suspended' where id=$1", [orgId])
  expect(await generate(staff, '4k', 'paid')).toMatchObject({ credit_pool: 'paid', org_id: null })
  expect(await shares(orgId, staff)).toEqual({ held_credits: 5, held_promo_credits: 0 })
  expect(await balances(staff)).toMatchObject({ credits: 25 })
})

// 批量也放开 (Owner 2026-11-29): a batch cell takes the batch's choice at any tier, one pool per batch.
async function batchCell(user: string, tier: Tier, choice: string, batch: string, position: number) {
  const inputs = { resolution: tier, attempt_id: randomUUID(), batch_id: batch, batch_position: position, batch_size: 3, batch_templates: 1, pool_choice: choice }
  return row(db, "select credit_pool, org_id from reserve_batch_cell($1,$2,'image',$3,$4,$5,null,null)", [randomUUID(), user, template, PRICE[tier], inputs])
}

it('pays a plain account’s batch from its free credits at 2K / 4K when the batch chose free', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 50 })
  const batch = randomUUID()
  expect(await batchCell(user, '2k', 'free', batch, 1)).toEqual({ credit_pool: 'free', org_id: null })
  expect(await batchCell(user, '4k', 'free', batch, 2)).toEqual({ credit_pool: 'free', org_id: null })
  // Free credits now short: the cell is refused, never charged to the paid credits.
  await refused(db, () => batchCell(user, '2k', 'free', batch, 3), 'CREDITS_INSUFFICIENT')
  expect(await balances(user)).toMatchObject({ credits: 500, free_credits: 0 })
})

it('pays a 1K batch from paid credits when the batch chose paid', async () => {
  const user = await createUser(db, { credits: 50, freeCredits: 50 })
  const batch = randomUUID()
  expect(await batchCell(user, '1k', 'paid', batch, 1)).toMatchObject({ credit_pool: 'paid' })
  expect(await balances(user)).toMatchObject({ credits: 40, free_credits: 50 })
})

it('refuses a cell from the other pool than the batch’s live cells, charging nothing', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 500 })
  const batch = randomUUID()
  expect(await batchCell(user, '2k', 'paid', batch, 1)).toMatchObject({ credit_pool: 'paid' })
  await refused(db, () => batchCell(user, '2k', 'free', batch, 2), 'INVALID_INPUT')
  expect(await balances(user)).toMatchObject({ credits: 480, free_credits: 500 })
  expect(await batchCell(user, '4k', 'paid', batch, 2)).toMatchObject({ credit_pool: 'paid' })
})

// Review on #1016: batch pages in production send no choice; an affiliate seat's batch there mixes
// a 1K promotion cell with a 2K paid one (2036), which must keep working.
it('lets a batch without a choice mix pools by tier, as before', async () => {
  const { orgId, staff } = await member(100, 100)
  await db.query('update orgs set affiliate_enabled = true where id=$1', [orgId])
  const batch = randomUUID()
  const cell = (tier: Tier, position: number) => row(db, "select credit_pool from reserve_batch_cell($1,$2,'image',$3,$4,$5,null,null)",
    [randomUUID(), staff, template, PRICE[tier], { resolution: tier, attempt_id: randomUUID(), batch_id: batch, batch_position: position, batch_size: 2, batch_templates: 1 }])
  expect(await cell('1k', 1)).toEqual({ credit_pool: 'free' })
  expect(await cell('2k', 2)).toEqual({ credit_pool: 'paid' })
  expect(await shares(orgId, staff)).toEqual({ held_credits: 80, held_promo_credits: 90 })
})

it('pays a seat’s batch from the org’s promotion share at any tier, as org works', async () => {
  const { orgId, staff } = await member(100, 100)
  const batch = randomUUID()
  expect(await batchCell(staff, '4k', 'free', batch, 1)).toEqual({ credit_pool: 'free', org_id: orgId })
  expect(await batchCell(staff, '2k', 'free', batch, 2)).toEqual({ credit_pool: 'free', org_id: orgId })
  expect(await shares(orgId, staff)).toEqual({ held_credits: 100, held_promo_credits: 50 })
  expect(await batchCell(staff, '4k', 'free', batch, 3)).toEqual({ credit_pool: 'free', org_id: orgId })
  // 20 promotion credits left: another 4K is refused, never the 100 paid ones.
  await refused(db, () => batchCell(staff, '4k', 'free', randomUUID(), 1), 'ORG_CREDITS_INSUFFICIENT')
  expect(await shares(orgId, staff)).toEqual({ held_credits: 100, held_promo_credits: 20 })
})

it('keeps partner calls on the 1897 rule: paid first, then free', async () => {
  const user = await createUser(db, { credits: 10, freeCredits: 10 })
  expect(await generate(user, '1k', undefined, 'graylum')).toMatchObject({ credit_pool: 'paid' })
  expect(await generate(user, '1k', undefined, 'graylum')).toMatchObject({ credit_pool: 'free' })
})

it('keeps the helper private', async () => {
  const fn = 'public._reserve_pool_for_tier(public.profiles,integer,text,text,text)'
  expect(await row(db, `select has_function_privilege('service_role',$1,'execute') s, has_function_privilege('authenticated',$1,'execute') u,
    has_function_privilege('anon',$1,'execute') a`, [fn])).toEqual({ s: false, u: false, a: false })
})
