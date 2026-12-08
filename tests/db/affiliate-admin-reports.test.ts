import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { exportCsv } from '@/core/affiliate/admin/export'
import { dossier } from '@/core/affiliate/admin/dossier-read'
import { commissions, duePayoutCount, payouts, referred } from '@/core/affiliate/admin/read'
import { readReferrerDetail } from '@/core/admin/user-identity/referrer'
import { findUser, overview } from '@/core/affiliate/admin/summary'
import { connectAdmin, createUser } from './helpers'
import { serviceSupabase } from './supabase-env'

let db: Client, actor: string, owner: string, buyer: string, other: string
let flaggedId: string
let slug: string
beforeAll(async () => {
  db = await connectAdmin()
  actor = await createUser(db)
  owner = await createUser(db)
  other = await createUser(db)
  buyer = await createUser(db)
  slug = 'qa-' + randomUUID().slice(0, 12)
  await db.query("update profiles set role='admin' where id=$1", [actor])
  await db.query("insert into affiliates(user_id,slug,status) values ($1,$2,'active'),($3,$4,'active')", [owner, slug, other, slug + '-o'])
  const sale = await db.query(
    "insert into payments(user_id,product_id,channel,amount_total,currency,method,stripe_session_id) values($1,'pack_m','stripe',2490,'usd','card',$2) returning id",
    [buyer, 'cs_' + randomUUID()],
  )
  await db.query("update profiles set referred_by=$1,referred_at=now(),referred_source='admin' where id=$2", [owner, buyer])
  const insert = await db.query(
    `insert into affiliate_commissions(payment_id,affiliate_user_id,level,product_id,rate_bp,base_usd,amount,status,confirm_after,flags)
    values($1,$2,1,'pack_m',1500,2490,373,'on_hold',now(),array['same_ip']),($1,$3,2,'pack_m',500,2490,124,'pending',now(),'{}') returning id`,
    [sale.rows[0].id, owner, other],
  )
  flaggedId = String(insert.rows[0].id)
  await db.query(
    `insert into affiliate_payouts(affiliate_user_id,period,amount,status,payout_snapshot)
    values ($1,current_date,20000,'due',$2::jsonb)`,
    [owner, JSON.stringify({ payout_method: 'wise', payout_details: '=sensitive-test-formula()' })],
  )
})
afterAll(async () => {
  // Delete only this suite's accounts; foreign keys cascade to the fixtures.
  if (db) {
    await db.query('delete from auth.users where id=any($1::uuid[])', [[owner, other, buyer, actor].filter(Boolean)])
    await db.end()
  }
})
it('loads the masked-to-the-public data in the admin area through the actual REST relationships', async () => {
  const api = serviceSupabase()
  expect((await dossier(api, actor, owner))?.slug).toBe(slug)
  expect((await readReferrerDetail(api, buyer))?.slug).toBe(slug)
  expect((await referred(api, owner)).items.map((r) => r.id)).toEqual([buyer])
  expect(await findUser(api, actor, 't2-' + buyer + '@example.test')).toMatchObject({ user_id: buyer, slug })
  expect((await overview(api, actor)).flagged).toBeGreaterThan(0)
  const actual = await payouts(api, { tab: 'payouts', affiliate: owner }, true)
  expect(actual.items[0].owner?.risks).toEqual([{ id: flaggedId, flags: ['same_ip'] }])
  const flagged = await commissions(api, { tab: 'commissions', affiliate: owner, flag: 'yes' })
  expect(flagged.items.map((r) => r.id)).toEqual([flaggedId])
})
it('exports only the selected affiliate and protects payout text from CSV formula interpretation', async () => {
  const api = serviceSupabase()
  const csv = await (await exportCsv(api, { tab: 'commissions', affiliate: owner })).text()
  expect(csv).toContain(owner)
  expect(csv).not.toContain(other)
  expect(csv).toContain('3.73')
  const payout = await (await exportCsv(api, { tab: 'payouts', affiliate: owner })).text()
  expect(payout).toContain("'=sensitive-test-formula()")
  const future = await (await exportCsv(api, { tab: 'commissions', affiliate: owner, from: '2099-01-01' })).text()
  expect(future.trim().split('\r\n')).toHaveLength(1)
})
it('streams the entire filtered export when the payout list exceeds one page', async () => {
  await db.query(
    `insert into affiliate_payouts(affiliate_user_id,period,amount,status,payout_snapshot)
       select $1, date '2010-01-01' + n, 20000, 'paid', '{}' from generate_series(0,30) n`,
    [other],
  )
  const csv = await (await exportCsv(serviceSupabase(), { tab: 'payouts', affiliate: other })).text()
  const ids = csv
    .trim()
    .split('\r\n')
    .slice(1)
    .map((line) => line.split(',')[0])
  expect(ids).toHaveLength(31)
  expect(new Set(ids).size).toBe(31)
  expect(csv).not.toContain(owner)
})

it('exports actual paid cents separately from the generated amount and preserves historical paid amounts', async () => {
  await db.query(
    `insert into affiliate_payouts(affiliate_user_id,period,amount,paid_amount,status,payout_snapshot)
       values ($1,'2001-01-01',1645,1496,'paid','{}'),($1,'2001-02-01',547,null,'paid','{}')`,
    [owner],
  )
  const api = serviceSupabase()
  const csvForPeriod = async (period: string) =>
    (await exportCsv(api, { tab: 'payouts', affiliate: owner, period })).text()
  expect(await csvForPeriod('2001-01-01')).toContain('"16.45","","1.49","14.96","0.00","14.96","","已付款"')
  expect(await csvForPeriod('2001-02-01')).toContain('"5.47","","0.00","5.47","0.00","5.47","","已付款"')
})

// Owner 2026-12-03: statements are listed in two places, enterprise accounts under 企业客户 and
// personal ones under 联盟营销. An account is an enterprise one when affiliates.org_id is set
// (admin_org_create with the affiliate switch on makes it, as in affiliate-org-payout-min). The
// split is made in the database (an inner join to the account), so these cases go through the
// real REST API. The org, its owner and the admin who created it stay behind, like every org
// fixture's: an org cannot be deleted while its member, ledger and account rows exist. Only the
// statements of these cases are removed.
async function scopeFixture() {
  const orgOwner = await createUser(db)
  // The org records who created it (orgs.created_by), and afterAll deletes this suite's `actor`,
  // so the org is created by an admin of its own that stays behind with it.
  const orgActor = await createUser(db)
  await db.query("update profiles set role='admin' where id=$1", [orgActor])
  const name = 'QA Scope ' + randomUUID().slice(0, 8)
  await db.query('select admin_org_create($1,$2)', [orgActor, { owner_user_id: orgOwner, name, affiliate_enabled: true }])
  const org = (await db.query('select id from orgs where owner_user_id=$1', [orgOwner])).rows[0].id as string
  return { orgOwner, org, name }
}
const removeStatements = (ids: unknown[]) => db.query('delete from affiliate_payouts where id=any($1::bigint[])', [ids])
// The 待打款 figures are whole-table counts, and other test files insert and delete due statements
// while this one runs. So the figures are compared with the same split made in SQL, and only when
// that SQL split read the same before and after the two REST reads: a window in which nothing
// moved. A busy table gets a few more tries; the comparison itself is never skipped.
const DUE_SQL = `select count(*) filter (where a.org_id is not null)::int as org, count(*) filter (where a.org_id is null)::int as personal
  from affiliate_payouts p join affiliates a on a.user_id = p.affiliate_user_id where p.status = 'due'`
async function dueInQuietWindow() {
  const api = serviceSupabase()
  for (let attempt = 0; attempt < 20; attempt++) {
    const before = (await db.query(DUE_SQL)).rows[0] as { org: number; personal: number }
    const rest = { org: await duePayoutCount(api, 'org'), personal: await duePayoutCount(api, 'personal') }
    const after = (await db.query(DUE_SQL)).rows[0] as { org: number; personal: number }
    if (before.org === after.org && before.personal === after.personal) return { rest, sql: after }
  }
  throw new Error('affiliate_payouts never held still for the due-count comparison')
}

it('splits statements into org accounts and personal ones, and narrows org ones by org name', async () => {
  const api = serviceSupabase()
  const { orgOwner, org, name } = await scopeFixture()
  // A period no other suite settles, so the three lists below hold exactly this case's rows.
  const period = '2031-07-15'
  const made = await db.query(
    "insert into affiliate_payouts(affiliate_user_id,period,amount,status,payout_snapshot) values ($1,$3,30000,'due','{}'::jsonb),($2,$3,40000,'due','{}'::jsonb) returning id",
    [orgOwner, owner, period],
  )
  try {
    const owners = async (f: Parameters<typeof payouts>[1]) => (await payouts(api, f)).items.map((r) => r.affiliate_user_id)
    expect(await owners({ tab: 'payouts', scope: 'org', q: name })).toEqual([orgOwner])
    expect(await owners({ tab: 'payouts', scope: 'org', q: name + '-none' })).toEqual([])
    expect(await owners({ tab: 'payouts', affiliate: orgOwner })).toEqual([orgOwner])
    // The links that lead to one enterprise account's statements (the org page's 佣金与结算 and
    // the account's dossier) open the enterprise list narrowed to that account, and find them.
    const linked = await payouts(api, { tab: 'payouts', scope: 'org', affiliate: orgOwner })
    expect(linked.items.map((r) => [r.affiliate_user_id, r.account?.org_id, r.account?.org?.name])).toEqual([[orgOwner, org, name]])
    expect(await owners({ tab: 'payouts', scope: 'org', affiliate: owner })).toEqual([])
    // Every statement of the period is on exactly one of the two lists.
    const ids = async (scope?: 'org' | 'personal') => (await payouts(api, { tab: 'payouts', period, scope })).items.map((r) => r.id).sort()
    const [all, orgs, personal] = await Promise.all([ids(), ids('org'), ids('personal')])
    expect(all).toEqual(made.rows.map((r) => String(r.id)).sort())
    expect([...orgs, ...personal].sort()).toEqual(all)
    expect(orgs.filter((id) => personal.includes(id))).toEqual([])
    expect(orgs).toHaveLength(1)
    // The 待打款 figures split the table exactly as SQL does (and so as the two lists do), and
    // this case's two due statements are in them, one on each side.
    const due = await dueInQuietWindow()
    expect(due.rest).toEqual(due.sql)
    expect(due.rest.org).toBeGreaterThanOrEqual(1)
    expect(due.rest.personal).toBeGreaterThanOrEqual(1)
  } finally {
    await removeStatements(made.rows.map((r) => r.id))
  }
})

it('pages and exports each list inside its own partition', async () => {
  const api = serviceSupabase()
  const { orgOwner, name } = await scopeFixture()
  // More than one page (30) on each side, on periods no other case uses.
  const made = await db.query(
    `insert into affiliate_payouts(affiliate_user_id,period,amount,status,payout_snapshot)
       select u, date '2032-01-01' + n, 10000 + n, 'paid', '{}' from unnest($1::uuid[]) u, generate_series(0,34) n returning id, affiliate_user_id`,
    [[orgOwner, owner]],
  )
  const idsOf = (user: string) => made.rows.filter((r) => r.affiliate_user_id === user).map((r) => String(r.id)).sort()
  try {
    const walk = async (f: Parameters<typeof payouts>[1]) => {
      const seen: string[] = []
      let cursor: string | undefined
      do {
        const page = await payouts(api, { ...f, cursor })
        expect(page.items.length).toBeLessThanOrEqual(30)
        seen.push(...page.items.map((r) => r.id))
        cursor = page.nextCursor ?? undefined
      } while (cursor)
      return seen
    }
    const orgPages = await walk({ tab: 'payouts', scope: 'org', q: name })
    expect([...orgPages].sort()).toEqual(idsOf(orgOwner))
    expect(new Set(orgPages).size).toBe(35)
    // `owner` also holds statements from the cases above: the walk returns all of them, once.
    const personalPages = await walk({ tab: 'payouts', scope: 'personal', affiliate: owner })
    const ownerIds = (await db.query('select id from affiliate_payouts where affiliate_user_id=$1', [owner])).rows.map((r) => String(r.id)).sort()
    expect([...personalPages].sort()).toEqual(ownerIds)
    expect(personalPages.length).toBeGreaterThan(30)
    expect(idsOf(owner).every((id) => personalPages.includes(id))).toBe(true)
    // The enterprise export: every row of the list, the org's name in its own column, no personal row.
    const lines = (await (await exportCsv(api, { tab: 'payouts', scope: 'org', q: name })).text()).trim().split('\r\n')
    expect(lines[0]).toContain('"企业"')
    expect(lines.slice(1)).toHaveLength(35)
    expect(lines.slice(1).every((line) => line.includes(`"${orgOwner}","${name}"`))).toBe(true)
    // The personal export of an enterprise account is empty: its statements are on the other list.
    const none = (await (await exportCsv(api, { tab: 'payouts', scope: 'personal', affiliate: orgOwner })).text()).trim().split('\r\n')
    expect(none).toHaveLength(1)
    expect(none[0]).not.toContain('"企业"')
  } finally {
    await removeStatements(made.rows.map((r) => r.id))
  }
})
