import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'

import { row } from './affiliate-fixtures'
import { seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner, refused } from './partner-promo-fixtures'

// Batch cells never take personal free credits (Owner 2026-12-01: 「批量创作只能使用付费积分。」 and
// 「企业用户支持使用推广积分或者他们的付费积分来使用批量创作功能。」, migration 2051), at every tier,
// 1K included: a personal account pays from paid credits (a free / promo choice is refused); an
// active org member from the org's paid share or its promotion share, one pool per batch; with the
// workspace off, 2034's paid fallback but never the member's own free credits. Replaces 2036's
// affiliate 1K exception and 2042's free batches.
//
// Phase one (Owner's control window 2026-12-01): reserve_batch_cell still takes an explicit choice
// as 2042 did, so pages deployed before 2051 keep working; the application refuses what the rule
// forbids (batch-pool-choice / batch-org-member-preflight test that path). These tests pin what the
// SQL does now; the [contract] follow-up tightens it.
let db: Client
let actor: string
let template: string
let m: Awaited<ReturnType<typeof months>>
const PRICE = { '1k': 10, '2k': 20 } as const
type Tier = keyof typeof PRICE
beforeAll(async () => { db = await connectAdmin() })
beforeEach(async () => {
  await db.query('begin')
  actor = await adminActor(db)
  m = await months(db)
  template = await seedTemplate(db, { visibleIn: ['web'], credits: { '1k': PRICE['1k'], '2k': PRICE['2k'], '3k': 30 } })
})
afterEach(async () => { await db.query('rollback') })
afterAll(async () => { await db.end() })

function cell(user: string, tier: Tier, choice?: string, batch = { id: randomUUID(), position: 1 }, marked = false) {
  const inputs = { ...(marked ? { pool_rule: '2051' } : {}), resolution: tier, attempt_id: randomUUID(), batch_id: batch.id, batch_position: batch.position, batch_size: 2, batch_templates: 1, ...(choice ? { pool_choice: choice } : {}) }
  return row(db, "select credit_pool, credits_cost, batch_id, org_id from reserve_batch_cell($1,$2,'image',$3,$4,$5,null,null)",
    [randomUUID(), user, template, PRICE[tier], inputs]) as Promise<{ credit_pool: string; credits_cost: number; batch_id: string; org_id: string | null }>
}
const jobs = async (user: string) => Number((await row(db, 'select count(*) n from generation_jobs where user_id=$1', [user])).n)
const profile = (user: string) => row(db, 'select credits, free_credits from profiles where id=$1', [user])

const seat = (orgId: string, user: string) => row(db, 'select held_credits, held_promo_credits from org_members where org_id=$1 and user_id=$2', [orgId, user])

// An affiliate org (both pools filled) and one member holding 100 paid and 100 promotion credits.
async function member(own: { credits?: number; freeCredits?: number } = {}) {
  const { orgId, owner } = await partner(db, actor)
  await db.query('select admin_partner_promo_topup($1,$2)', [actor, { org_id: orgId, recipient: owner, period: m.current, credits: 5000, reason: 't', request_key: randomUUID() }])
  await db.query('select admin_org_grant($1,$2)', [actor, { org_id: orgId, kind: 'bank_grant', credits: 5000, request_id: 'bank:' + randomUUID() }])
  const staff = await createUser(db, own)
  await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [staff, orgId])
  await db.query('select org_allocate($1,$2,$3,$4)', [owner, staff, 100, randomUUID()])
  await db.query('select org_allocate_promo($1,$2,$3,$4)', [owner, staff, 100, randomUUID()])
  return { orgId, staff }
}

it('pays a plain account’s 1K and 2K batch cells from paid credits, never its free credits', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 500 })
  expect(await cell(user, '1k')).toMatchObject({ credit_pool: 'paid', credits_cost: PRICE['1k'] })
  expect(await cell(user, '2k', 'paid')).toMatchObject({ credit_pool: 'paid', credits_cost: PRICE['2k'] })
  expect(await profile(user)).toMatchObject({ credits: 470, free_credits: 500 })
  // The stored inputs say which pool paid, whatever the request sent.
  expect(await row(db, "select count(*)::int n from generation_jobs where user_id=$1 and inputs->>'pool_choice'='paid'", [user])).toEqual({ n: 2 })
})

// Phase one: an explicit free choice still reaches the free pool here, as 2042, so old pages keep
// working; runGeneration refuses it before this is called (batch-pool-choice.test.ts).
it('still takes a personal account’s explicit free choice in SQL (phase one, 2042)', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 500 })
  expect(await cell(user, '2k', 'free')).toMatchObject({ credit_pool: 'free' })
  expect(await profile(user)).toMatchObject({ credits: 500, free_credits: 480 })
})

it('refuses a 1K cell its paid credits cannot cover, however many free credits there are', async () => {
  const user = await createUser(db, { credits: PRICE['1k'] - 1, freeCredits: 500 })
  await refused(db, () => cell(user, '1k'), 'CREDITS_INSUFFICIENT')
  expect(await jobs(user)).toBe(0)
  expect(await profile(user)).toMatchObject({ credits: PRICE['1k'] - 1, free_credits: 500 })
})

it('pays an org member’s 1K and 2K cells from the org’s paid share when it chose paid', async () => {
  const { orgId, staff } = await member({ credits: 500, freeCredits: 500 })
  expect(await cell(staff, '1k', 'paid')).toMatchObject({ credit_pool: 'paid', credits_cost: PRICE['1k'], org_id: orgId })
  expect(await cell(staff, '2k', 'paid')).toMatchObject({ credit_pool: 'paid', credits_cost: PRICE['2k'], org_id: orgId })
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 70, held_promo_credits: 100 })
  // Used up: the promotion share never stands in for the paid one.
  for (let i = 0; i < 3; i += 1) await cell(staff, '2k', 'paid')
  expect(await cell(staff, '1k', 'paid')).toMatchObject({ credit_pool: 'paid' })
  await refused(db, () => cell(staff, '1k', 'paid'), 'ORG_CREDITS_INSUFFICIENT')
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 0, held_promo_credits: 100 })
})

// Only pages from before 2051 send a member's batch cell without a choice: 1996 still decides it,
// which the new rule allows (either org share).
it('keeps 1996 for an org member’s cell without a choice', async () => {
  const { orgId, staff } = await member()
  expect(await cell(staff, '1k')).toMatchObject({ credit_pool: 'free', org_id: orgId })
  expect(await cell(staff, '2k')).toMatchObject({ credit_pool: 'paid', org_id: orgId })
})

it('pays an org member’s promo cells from the promotion share at 1K and 2K, whatever the affiliate switch', async () => {
  const { orgId, staff } = await member({ credits: 500, freeCredits: 500 })
  await db.query('update orgs set affiliate_enabled=false where id=$1', [orgId])
  expect(await cell(staff, '1k', 'promo')).toMatchObject({ credit_pool: 'free', credits_cost: PRICE['1k'], org_id: orgId })
  expect(await cell(staff, '2k', 'free')).toMatchObject({ credit_pool: 'free', credits_cost: PRICE['2k'], org_id: orgId })
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 100, held_promo_credits: 70 })
  // Since 2056 the share is the org's shared promotion pool; a monthly cap of 100 stops it here:
  // refused, never the paid share or the member's own 500 free credits.
  const owner = (await db.query('select owner_user_id from orgs where id=$1', [orgId])).rows[0].owner_user_id
  await db.query('select org_set_promo_limit($1,$2,$3)', [owner, { members: [staff], limit: 100 }, randomUUID()])
  for (let i = 0; i < 3; i += 1) await cell(staff, '2k', 'promo')
  expect(await cell(staff, '1k', 'promo')).toMatchObject({ credit_pool: 'free' })
  await refused(db, () => cell(staff, '1k', 'promo'), 'ORG_PROMO_LIMIT')
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 100, held_promo_credits: 0 })
})

it('keeps one pool per batch', async () => {
  const { orgId, staff } = await member()
  const id = randomUUID()
  expect(await cell(staff, '2k', 'paid', { id, position: 1 })).toMatchObject({ credit_pool: 'paid' })
  await refused(db, () => cell(staff, '2k', 'promo', { id, position: 2 }), 'INVALID_INPUT')
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 80, held_promo_credits: 100 })
})

// Workspace off (2034): paid → the org's paid share when it covers the cell, else the member's own
// paid credits; promo → the promotion share when it covers the cell. (Phase one still lets SQL fall
// back to the member's own free credits; runGeneration refuses that, batch-org-member-preflight.)
it('pays a seat of an org whose workspace is off from paid credits or the promotion share', async () => {
  const { orgId, staff } = await member({ credits: 0, freeCredits: 500 })
  await db.query('update orgs set status=$2 where id=$1', [orgId, 'suspended'])
  expect(await cell(staff, '1k', 'paid')).toMatchObject({ credit_pool: 'paid' })
  expect(await cell(staff, '1k', 'promo')).toMatchObject({ credit_pool: 'free' })
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 90, held_promo_credits: 90 })
  // 5 paid credits left in all: a 1K paid cell is refused, never from free credits.
  await db.query('update profiles set credits=5 where id=$1', [staff])
  await refused(db, () => cell(staff, '1k', 'paid'), 'CREDITS_INSUFFICIENT')
})

// Cells from the new code carry pool_rule '2051': the rule then holds inside the reservation
// transaction, whatever happened since runGeneration's own check (Codex review on #1046).
const marked = (user: string, tier: Tier, choice?: string) => cell(user, tier, choice, { id: randomUUID(), position: 1 }, true)

it('refuses a marked personal free / promo cell before anything is reserved, and pays a marked cell without a choice', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 500 })
  for (const choice of ['free', 'promo']) await refused(db, () => marked(user, '1k', choice), 'INVALID_INPUT')
  expect(await marked(user, '1k')).toMatchObject({ credit_pool: 'paid' })
  expect(await profile(user)).toMatchObject({ credits: 490, free_credits: 500 })
})

it('pays a marked member cell without a choice from the paid share, not by the tier', async () => {
  const { orgId, staff } = await member()
  expect(await marked(staff, '1k')).toMatchObject({ credit_pool: 'paid', org_id: orgId })
  expect(await marked(staff, '1k', 'promo')).toMatchObject({ credit_pool: 'free', org_id: orgId })
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 90, held_promo_credits: 90 })
})

// The race: the promotion share was spent after runGeneration's check. With the workspace off, 2034
// would take the member's own free credits; the marked cell is refused and nothing is charged.
it('refuses a marked promo cell the promotion share no longer covers, never the member’s own free credits', async () => {
  const { orgId, staff } = await member({ credits: 0, freeCredits: 500 })
  await db.query('update orgs set status=$2 where id=$1', [orgId, 'suspended'])
  await db.query('update org_members set held_promo_credits=5 where org_id=$1 and user_id=$2', [orgId, staff])
  await refused(db, () => marked(staff, '1k', 'promo'), 'CREDITS_INSUFFICIENT')
  expect(await profile(staff)).toMatchObject({ free_credits: 600 })
  expect(await jobs(staff)).toBe(0)
})
