import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { connectAdmin, createUser } from './helpers'
import { seedCatalogPolicy } from './catalog-policy'

// 2074: a Waffo attempt that names a percent is held to the code like a Stripe one, at Waffo's
// own rounding (the fraction of a cent is dropped); one that names none keeps paying in full.
let db: Client
let user: string
let code: string
let token: string
beforeEach(async () => {
  db = await connectAdmin()
  await db.query('begin')
  await seedCatalogPolicy(db)
  user = await createUser(db)
  code = randomUUID()
  token = randomUUID()
  await db.query(`insert into public.codes(id,kind,code,discount_percent,discount_products,discount_duration,discount_months,stripe_coupon_id)
    values($1,'campaign','SPRING25',25,array['starter_monthly'],'repeating',3,'coupon_spring')`, [code])
  await db.query(`insert into public.code_redemptions(code_id,kind,user_id,context,status,checkout_prepared,checkout_token,checkout_expires_at)
    values($1,'campaign',$2,'paywall','ok',true,$3,now()+interval '30 minutes')`, [code, user, token])
})
afterEach(async () => {
  await db.query('rollback')
  await db.end()
})

async function rejects(f: () => Promise<unknown>, error: string) {
  await db.query('savepoint failure')
  await expect(f()).rejects.toThrow(error)
  await db.query('rollback to failure')
}

const params = (over: Record<string, unknown> = {}, meta: Record<string, unknown> = {}) =>
  ({ couponId: 'CPN_spring', metadata: { code_id: code, quoted_net_cents: '1493', ...meta }, ...over })
const verify = (channel: string, net: number, percent: number | null, p: object, t = token) => db.query(
  "select admin.catalog_buyer_terms($1,'starter_monthly',1990,$2,$3,1990,$4,$5,$6)", [user, t, channel, net, percent, p])

it('returns the code duration and months for the Waffo coupon', async () => {
  const { rows: [row] } = await db.query("select public.checkout_discount($1,'starter_monthly') d", [user])
  expect(row.d).toMatchObject({ code_id: code, percent: 25, duration: 'repeating', months: 3 })
})

it('accepts a reserved Waffo code at the floored price with our coupon locked', async () => {
  await verify('waffo', 1493, 25, params())
  await rejects(() => verify('waffo', 1492, 25, params({}, { quoted_net_cents: '1492' })), 'CODE_CHECKOUT_OFFER_CHANGED')
  await rejects(() => verify('waffo', 1493, 25, params({ couponId: undefined })), 'CODE_CHECKOUT_OFFER_CHANGED')
  await rejects(() => verify('waffo', 1493, 25, params({ allowPromotionCodes: false })), 'CODE_CHECKOUT_OFFER_CHANGED')
  await rejects(() => verify('waffo', 1493, 25, params({}, { quoted_net_cents: '1990' })), 'CODE_CHECKOUT_OFFER_CHANGED')
  await rejects(() => verify('waffo', 1493, 25, params(), randomUUID()), 'CODE_CHECKOUT_OFFER_CHANGED')
  // Stripe keeps rounding half up: 25% of $19.90 is $4.975 → $4.98.
  await db.query(`select admin.catalog_buyer_terms($1,'starter_monthly',1990,$2,'stripe',1990,1492,25,$3)`,
    [user, token, { metadata: { code_id: code }, discounts: [{ coupon: 'coupon_spring' }] }])
})

it('lets a Waffo attempt without a percent pay in full, as before, but never with a coupon', async () => {
  await verify('waffo', 1990, null, { metadata: {}, allowPromotionCodes: false })
  await rejects(() => verify('waffo', 1990, null, { couponId: 'CPN_spring', metadata: {} }), 'CODE_CHECKOUT_OFFER_CHANGED')
  await db.query('update public.code_redemptions set discount_void_at = now() where code_id = $1', [code])
  await rejects(() => verify('waffo', 1493, 25, params()), 'CODE_CHECKOUT_OFFER_CHANGED')
})
