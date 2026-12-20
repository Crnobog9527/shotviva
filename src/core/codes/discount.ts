// Imported directly by the paywall, the pack prices and the discount summary: the codes index
// also re-exports the zod invite-reward schema, which must not reach the browser.

// How each payment channel rounds a percentage coupon on one USD line item. Stripe rounds the
// discount half up to cents; Waffo drops the fraction of a cent (measured in its test mode
// 2026-12-20: 15% of $49.90 is −$7.48, 25% of $19.90 −$4.97, 33% of $9.90 −$3.26).
export type DiscountRounding = 'half_up' | 'floor'

export const channelRounding = (channel: 'stripe' | 'waffo'): DiscountRounding => channel === 'waffo' ? 'floor' : 'half_up'

// One USD line item, quantity one. Round the discount to cents before subtracting it.
export function discountedPriceCents(priceCents: number, percent: number, rounding: DiscountRounding = 'half_up'): number {
  const subtotal = BigInt(priceCents)
  const discount = (subtotal * BigInt(percent) + BigInt(rounding === 'floor' ? 0 : 50)) / BigInt(100)
  return Number(subtotal - discount)
}

// Chinese discount names express the fraction paid. 25% off is 七五折.
export function percentZh(percent: number): string {
  const paid = 100 - percent
  return `${paid % 10 === 0 ? paid / 10 : paid} 折`
}
