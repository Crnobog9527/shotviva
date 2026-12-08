import { randomUUID } from 'node:crypto'

import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { anonClient, connectAdmin, createUser } from './helpers'

// admin_checkout_attempts (2053) and the created_at column it pages on (2052): 「发起支付未完成」 lists
// every checkout a person opened with its status, newest first. admin_user_checkout_attempts (2061)
// is the same rows for one person in the user dialog, admins included, with a payment summary. The
// fixture lives in 2001 so rows other files write today never fall inside the page read here, and
// is rolled back afterwards.

let db: Client
const ids: Record<string, string> = {}
type Row = { token: string; status: string; later_paid: boolean; locale: string | null; in_wechat: boolean; images: number; signed_up_at: string; user_id: string }

async function person(name: string, role: 'user' | 'admin' = 'user') {
  const id = await createUser(db)
  await db.query("update public.profiles set created_at = '2001-05-01T00:00:00Z', role = $2 where id = $1", [id, role])
  ids[name] = id
  return id
}

type Attempt = { user: string; at: string; channel?: 'stripe' | 'waffo'; expires?: string; settled?: boolean; meta?: Record<string, string> }

async function attempt(name: string, a: Attempt) {
  const token = randomUUID()
  await db.query(
    `insert into admin.catalog_checkout_attempts(token,user_id,product_id,revision,channel,request_hash,price_id,unit_cents,
       net_cents,credits,method,form,expires_at,params,created_at,settled_at)
     values($1,$2,'pack_s',2,$3,'t','price_Attempts',990,990,990,'alipay','one_time',$4,$5,$6,$7)`,
    [token, a.user, a.channel ?? 'waffo', a.expires ?? '2001-05-02T00:30:00Z', JSON.stringify({ metadata: a.meta ?? {} }), a.at, a.settled ? a.at : null],
  )
  ids[name] = token
}

async function list(unfinished: boolean, before: [string, string] | null = null): Promise<Row[]> {
  const { rows } = await db.query<{ r: Row[] }>('select public.admin_checkout_attempts($1, $2, $3, 30) as r', [
    unfinished,
    before?.[0] ?? '2001-12-31T00:00:00Z',
    before?.[1] ?? 'ffffffff-ffff-4fff-bfff-ffffffffffff',
  ])
  return rows[0]!.r
}

let unfinished: Row[]
let all: Row[]
let paged: Row[]
let column: { has_default: boolean; not_null: boolean }
type One = { rows: Row[]; payments: number; unfinished: number; last_at: string | null }
let buyerOnly: One
let adminOnly: One
let nobody: One

async function one(user: string): Promise<One> {
  const { rows } = await db.query<{ r: One }>('select public.admin_user_checkout_attempts($1, 20) as r', [user])
  return rows[0]!.r
}

beforeAll(async () => {
  db = await connectAdmin()
  await db.query('begin')
  try {
    const buyer = await person('buyer')
    const admin = await person('admin', 'admin')
    await attempt('expired', { user: buyer, at: '2001-05-02T00:00:00Z', meta: { locale: 'zh', in_wechat: 'true' } })
    await attempt('open', { user: buyer, at: '2001-05-03T00:00:00Z', channel: 'stripe', expires: '2999-01-01T00:00:00Z', meta: { locale: 'en' } })
    await attempt('paid', { user: buyer, at: '2001-05-04T00:00:00Z', settled: true })
    await attempt('adminOnly', { user: admin, at: '2001-05-05T00:00:00Z' })
    await db.query(
      `insert into public.payments(user_id,product_id,channel,waffo_order_id,waffo_payment_id,amount_total,amount_tax,amount_refunded,currency,method,status,created_at)
       values($1,'pack_s','waffo',$2,$3,990,0,0,'usd','alipay','paid','2001-05-04T00:05:00Z')`,
      [buyer, `wf-${randomUUID()}`, `PAY_${randomUUID().slice(0, 8)}`],
    )
    unfinished = await list(true)
    all = await list(false)
    const open = unfinished.find((r) => r.token === ids.open)!
    paged = await list(true, ['2001-05-03T00:00:00Z', open.token])
    const { rows } = await db.query<{ has_default: boolean; not_null: boolean }>(
      `select column_default is not null as has_default, is_nullable = 'NO' as not_null from information_schema.columns
        where table_schema = 'admin' and table_name = 'catalog_checkout_attempts' and column_name = 'created_at'`,
    )
    column = rows[0]!
    buyerOnly = await one(buyer)
    adminOnly = await one(admin)
    nobody = await one(await person('nobody'))
  } finally {
    await db.query('rollback')
  }
}, 60_000)

afterAll(async () => {
  await db.end()
})

describe('admin_checkout_attempts', () => {
  it('lists the unpaid checkouts newest first, admins left out', () => {
    expect(unfinished.map((r) => r.token)).toEqual([ids.open, ids.expired])
  })

  it('adds the paid ones on request', () => {
    expect(all.map((r) => r.token)).toEqual([ids.paid, ids.open, ids.expired])
    expect(all.map((r) => r.status)).toEqual(['paid', 'open', 'expired'])
  })

  it('reads locale and the WeChat browser flag from the saved metadata', () => {
    const [open, expired] = unfinished
    expect([open!.locale, open!.in_wechat]).toEqual(['en', false])
    expect([expired!.locale, expired!.in_wechat]).toEqual(['zh', true])
  })

  it('marks a person who paid after the attempt, and carries the sign-up time', () => {
    expect(unfinished.every((r) => r.later_paid)).toBe(true)
    expect(Date.parse(unfinished[0]!.signed_up_at)).toBe(Date.parse('2001-05-01T00:00:00Z'))
    expect(unfinished[0]!.images).toBe(0)
  })

  it('pages after a (created_at, token) cursor', () => {
    expect(paged.map((r) => r.token)).toEqual([ids.expired])
  })

  it('fills created_at on insert for code that never names it', () => {
    expect(column).toEqual({ has_default: true, not_null: true })
  })

  it('is not callable by a client role', async () => {
    const { error } = await anonClient().rpc('admin_checkout_attempts', {})
    expect(error).not.toBeNull()
  })
})

describe('admin_user_checkout_attempts', () => {
  it('gives one person the very rows the list gives, newest first', () => {
    expect(buyerOnly.rows).toEqual(all)
  })

  it("shows an admin account's own attempts, which the list leaves out", () => {
    expect(adminOnly.rows.map((r) => r.token)).toEqual([ids.adminOnly])
    expect(adminOnly.rows[0]!.user_id).toBe(ids.admin)
  })

  it('counts payments and unsettled attempts and names the latest attempt', () => {
    expect([buyerOnly.payments, buyerOnly.unfinished]).toEqual([1, 2])
    expect(Date.parse(buyerOnly.last_at!)).toBe(Date.parse('2001-05-04T00:00:00Z'))
    expect(nobody).toEqual({ rows: [], payments: 0, unfinished: 0, last_at: null })
  })

  it('is not callable by a client role', async () => {
    const { error } = await anonClient().rpc('admin_user_checkout_attempts', { p_user: ids.buyer })
    expect(error).not.toBeNull()
  })
})
