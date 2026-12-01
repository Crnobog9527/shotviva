import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'

import { row } from './affiliate-fixtures'
import { seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner, refused } from './partner-promo-fixtures'

// Batch create is paid credits only (Owner 2026-12-01 「批量创作只能使用付费积分。」, migration
// 2051): every batch cell, 1K included, is reserved from the paid pool; a free or promo choice is
// refused; an org member pays from the org's paid share (workspace on) or 2034's paid fallback
// (workspace off). Replaces 2036's affiliate 1K exception and 2042's free batches.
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

function cell(user: string, tier: Tier, choice?: string) {
  const inputs = { resolution: tier, attempt_id: randomUUID(), batch_id: randomUUID(), batch_position: 1, batch_size: 2, batch_templates: 1, ...(choice ? { pool_choice: choice } : {}) }
  return row(db, "select credit_pool, credits_cost, batch_id from reserve_batch_cell($1,$2,'image',$3,$4,$5,null,null)",
    [randomUUID(), user, template, PRICE[tier], inputs]) as Promise<{ credit_pool: string; credits_cost: number; batch_id: string }>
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

it('refuses a free or promo choice on a batch cell, charging nothing', async () => {
  const user = await createUser(db, { credits: 500, freeCredits: 500 })
  for (const choice of ['free', 'promo']) {
    for (const tier of ['1k', '2k'] as const) await refused(db, () => cell(user, tier, choice), 'INVALID_INPUT')
  }
  expect(await jobs(user)).toBe(0)
  expect(await profile(user)).toMatchObject({ credits: 500, free_credits: 500 })
})

it('refuses a 1K cell its paid credits cannot cover, however many free credits there are', async () => {
  const user = await createUser(db, { credits: PRICE['1k'] - 1, freeCredits: 500 })
  await refused(db, () => cell(user, '1k'), 'CREDITS_INSUFFICIENT')
  expect(await jobs(user)).toBe(0)
  expect(await profile(user)).toMatchObject({ credits: PRICE['1k'] - 1, free_credits: 500 })
})

// The old 2036 path (an affiliate seat's 1K cell from the promotion share) is gone.
it('pays an affiliate org member’s 1K and 2K cells from the org’s paid share, never the promotion share', async () => {
  const { orgId, staff } = await member({ credits: 500, freeCredits: 500 })
  expect(await cell(staff, '1k')).toMatchObject({ credit_pool: 'paid', credits_cost: PRICE['1k'] })
  expect(await cell(staff, '2k')).toMatchObject({ credit_pool: 'paid', credits_cost: PRICE['2k'] })
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 70, held_promo_credits: 100 })
  await refused(db, () => cell(staff, '1k', 'promo'), 'INVALID_INPUT')
  // Once the paid share is used up, the 100 promotion credits never stand in for it.
  for (let i = 0; i < 3; i += 1) await cell(staff, '2k')
  expect(await cell(staff, '1k')).toMatchObject({ credit_pool: 'paid' })
  await refused(db, () => cell(staff, '1k'), 'ORG_CREDITS_INSUFFICIENT')
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 0, held_promo_credits: 100 })
})

// Workspace off (2034): the org's paid share when it covers the cell, else the member's own paid
// credits; never the promotion share or the member's own free credits.
it('pays a seat of an org whose workspace is off from paid credits only', async () => {
  const { orgId, staff } = await member({ credits: 0, freeCredits: 500 })
  await db.query('update orgs set status=$2 where id=$1', [orgId, 'suspended'])
  expect(await cell(staff, '1k')).toMatchObject({ credit_pool: 'paid' })
  expect(await seat(orgId, staff)).toMatchObject({ held_credits: 90, held_promo_credits: 100 })
  // 5 paid credits left (the org's share and the member's own together): a 1K cell (10) is
  // refused; the 100 promotion credits and 500 own free credits never pay it.
  await db.query('update profiles set credits=5 where id=$1', [staff])
  await refused(db, () => cell(staff, '1k'), 'CREDITS_INSUFFICIENT')
  expect(await seat(orgId, staff)).toMatchObject({ held_promo_credits: 100 })
})
