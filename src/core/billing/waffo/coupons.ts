import 'server-only'

import { createHash } from 'node:crypto'

import { z } from 'zod'

import type { SiteProduct } from '../../config'
import { AppError } from '../../errors'
import type { WaffoCouponApi } from './client'

// A campaign code's discount on Waffo (Owner 2026-12-20, option A): one Waffo coupon per code and
// billing rule, applied with `couponId` when our server creates the session, so the buyer sees the
// discount but no code and cannot remove it (docs.waffo.ai guides/discounts). Our database still
// decides who may use which code on which product; the coupon is store-wide, has no expiry and no
// use limit. A Waffo coupon's expiry would also end the discount on subscriptions already running,
// and its terms cannot be edited, only deactivated, so a coupon is found again by its name.

export type CodeDiscountTerms = { percent: number; duration: 'once' | 'repeating' | 'forever'; months: number | null }
export type WaffoCouponTerms = { percent: number; duration: 'once' | 'repeating' | 'forever'; periods: number | null }

// Waffo counts a repeating discount in billing periods, Stripe in months: N months of a yearly
// plan are its first ceil(N / 12) years, as Stripe bills them. A one-time order is discounted once
// whatever the coupon says, so every one-time order shares the `once` coupon.
export function waffoCouponTerms(code: CodeDiscountTerms, product: Pick<SiteProduct, 'interval'>, recurring: boolean): WaffoCouponTerms {
  if (!recurring || code.duration === 'once') return { percent: code.percent, duration: 'once', periods: null }
  if (code.duration === 'forever') return { percent: code.percent, duration: 'forever', periods: null }
  if (!code.months || code.months < 1) throw new AppError('INTERNAL', 'Repeating code without months')
  const periods = product.interval === 'year' ? Math.ceil(code.months / 12) : code.months
  return { percent: code.percent, duration: 'repeating', periods }
}

// How many billing periods of this order the coupon discounts, for the webhook: '1', 'N' or
// 'forever'. Kept in the order metadata, which Waffo repeats on every renewal.
export const discountedPeriods = (terms: WaffoCouponTerms): string =>
  terms.duration === 'forever' ? 'forever' : String(terms.periods ?? 1)

export function couponName(codeId: string, terms: WaffoCouponTerms): string {
  return `sv:${codeId}:${terms.percent}:${terms.duration}${terms.periods ? ':' + terms.periods : ''}`
}

const couponSchema = z.object({
  id: z.string().regex(/^CPN_[A-Za-z0-9]+$/),
  name: z.string(),
  status: z.literal('active'),
  discountType: z.literal('percentage'),
  percentOff: z.number(),
  duration: z.enum(['once', 'repeating', 'forever']),
  durationInPeriods: z.number().int().nullable(),
  productIds: z.array(z.string()),
  redeemBy: z.string().nullable(),
})
type Coupon = z.infer<typeof couponSchema>

// A coupon found by name must still say what the name says: anyone with dashboard access could
// have created a look-alike, and a wrong coupon would charge a wrong amount.
function matches(coupon: Coupon, name: string, terms: WaffoCouponTerms) {
  return coupon.name === name && coupon.percentOff === terms.percent && coupon.duration === terms.duration
    && coupon.durationInPeriods === terms.periods && coupon.productIds.length === 0 && coupon.redeemBy === null
}

const found = z.object({ coupons: z.array(z.unknown()) })
const created = z.object({ coupon: couponSchema })

// Per server instance: a coupon never changes, so its id can be kept for the instance's life.
const cache = new Map<string, string>()

export async function ensureWaffoCoupon(
  api: WaffoCouponApi,
  store: { storeId: string; merchantId: string },
  codeId: string,
  terms: WaffoCouponTerms,
): Promise<string> {
  const name = couponName(codeId, terms)
  const key = `${store.storeId}:${name}`
  const cached = cache.get(key)
  if (cached) return cached
  const listed = found.parse(await api.findCoupons(store.storeId, name)).coupons
    .map(row => couponSchema.safeParse(row)).flatMap(row => (row.success && matches(row.data, name, terms) ? [row.data] : []))
  const id = listed[0]?.id ?? (await createCoupon(api, store, name, terms))
  cache.set(key, id)
  return id
}

async function createCoupon(api: WaffoCouponApi, store: { storeId: string; merchantId: string }, name: string, terms: WaffoCouponTerms) {
  // The same key for the same coupon: two checkouts creating it at once get one coupon back.
  const digest = createHash('sha256').update(`${store.storeId}:${name}`).digest('hex').slice(0, 32)
  const result = created.safeParse(await api.createCoupon({
    storeId: store.storeId,
    name,
    discount: { type: 'percentage', percentOff: terms.percent },
    duration: terms.duration,
    ...(terms.periods && { durationInPeriods: terms.periods }),
  }, `${store.merchantId}-sv-coupon-${digest}`))
  if (!result.success || !matches(result.data.coupon, name, terms)) throw new AppError('INTERNAL', 'Waffo created an unexpected coupon')
  return result.data.coupon.id
}

export function resetWaffoCouponCache() {
  cache.clear()
}
