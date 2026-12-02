// "About N photos a month" on the plans (paywall and /pricing): a plan's monthly credits over one
// fixed baseline, never over the catalogue's cheapest template (Owner 2026-12-02: a count that
// divides by the cheapest price reads as false advertising). No server-only import: the tier cards
// render it in the browser.

type Resolution = '1k' | '2k' | '4k'
export type PricedTemplate = { imageOptions?: { resolutions: readonly string[] }; creditsCost: Record<Resolution, number> }

// Credits per image behind every "about N images" figure, in English and Chinese: what one
// food-template image costs at 1K or 2K. One named setting, so no page quotes its own divisor.
export const IMAGE_COUNT_BASELINE_CREDITS = 90

// Whole images only (rounded down); null when the credits do not cover one.
export function imageCount(credits: number): number | null {
  if (!Number.isFinite(credits) || credits < IMAGE_COUNT_BASELINE_CREDITS) return null
  return Math.floor(credits / IMAGE_COUNT_BASELINE_CREDITS)
}

// What each offered template charges at one resolution; a template that does not offer it,
// or a missing or zero price, is left out.
export function tierCreditPrices(live: readonly PricedTemplate[], tier: Resolution): number[] {
  return live
    .filter((template) => !template.imageOptions || template.imageOptions.resolutions.includes(tier))
    .map((template) => template.creditsCost[tier])
    .filter((n) => Number.isFinite(n) && n > 0)
}
