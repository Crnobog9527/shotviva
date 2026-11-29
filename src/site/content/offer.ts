import { tierOffers, yearlySaving as yearlySavingOf, type YearlySaving } from '@/core/billing/paywall/offer'
import { memberPackOff } from '@/core/billing/paywall/perks'
import { MEMBERSHIP_TIERS, PRICE_PENDING, usdPerHundredCredits, type MembershipProduct, type SiteProduct, type UsdRange } from '@/core/config'
import { MAX_UPLOAD_BYTES, UPLOAD_CONTENT_TYPES } from '@/core/storage/rules'

import { site } from '../site.config'

// Every public number on the marketing pages is read here, never typed into copy (建站规格 G3).
// Live pages pass published offers; offline copy uses the phase-one baseline.

// Per-template capabilities and charges come from the live catalogue.
// `px` is each tier's square size, the number the site has always published (2880 for 4K; a
// 16:9 4K photo is 3840×2160, which the workspace shows next to the tier). Which tiers a
// template offers depends on its model.
export const OUTPUT_TIERS = [
  { name: '1K', px: 1024, use: 'social posts and delivery apps' },
  { name: '2K', px: 2048, use: 'websites and online stores' },
  { name: '4K', px: 2880, use: 'print and zoom' },
] as const

export const tierNames = OUTPUT_TIERS.map((tier) => tier.name)

// "1K, 2K or 4K"
export const tierList = `${tierNames.slice(0, -1).join(', ')} or ${tierNames.at(-1)}`

// "1K 1024 px, 2K 2048 px, 4K 2880 px" (square sizes)
export const tierPixels = OUTPUT_TIERS.map((tier) => `${tier.name} ${tier.px} px`).join(', ')

// "from N credits" / "From N credits": N is the cheapest Standard price among the published web
// templates (建站规格 G4, gap audit A1), known only when the page renders. Copy carries these
// markers; the page fills them from the catalogue (fillCredits in ./credits).
export const fromCredits = '⟦from-credits⟧'
export const FromCredits = '⟦From-credits⟧'

// "One product, three styled photos": the home demo and the two bills (DESIGN §6.9 item 6).
export const SET_PHOTOS = 3

// Cheapest published Standard price and whether it is shared by every template, and the signup
// gift's amount (system_settings signup_gift_credits, 2008).
export type CreditFacts = { from: number; same: boolean; gift: number }

// The signup gift's amount: the Owner sets it in the admin, so copy carries this marker and the page
// fills it from the cached setting when it renders (fillCredits in ./credits), like fromCredits.
export const giftCredits = '⟦gift-credits⟧'

// Public signup copy states the credit grant; the selected template determines the number of photos.
export const freeImagesLabel = `${giftCredits} free credits`
export const FreeImagesLabel = freeImagesLabel
export const FreeImagesTitle = `${giftCredits} Free Credits`
export const FreeImagesShort = freeImagesLabel

export const MENU_DISHES = 10

// "JPG, PNG or WebP, up to 20MB"
const FORMAT_NAMES: Record<string, string> = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP' }
const formats = UPLOAD_CONTENT_TYPES.map((type) => FORMAT_NAMES[type] ?? type)
export const uploadLimits = `${formats.slice(0, -1).join(', ')} or ${formats.at(-1)}, up to ${MAX_UPLOAD_BYTES / 1024 / 1024}MB`

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', zh: 'Simplified Chinese' }
export const languages = site.locales.enabled.map((code) => LANGUAGE_NAMES[code] ?? code).join(', ')

export function product(id: string, products: readonly SiteProduct[] = site.billing.products): SiteProduct | undefined {
  return products.find((p) => p.id === id && p.priceUsd > 0)
}

// "$19.90", "$139"
export function usd(amount: number): string {
  return Number.isInteger(amount) ? `$${amount.toLocaleString('en-US')}` : `$${amount.toFixed(2)}`
}

export function priceOf(id: string): string {
  const found = product(id)
  return found ? usd(found.priceUsd) : PRICE_PENDING
}

export function creditsOf(id: string): string {
  const found = product(id)
  return found ? found.credits.toLocaleString('en-US') : PRICE_PENDING
}

export function perHundredCredits(id: string, products: readonly SiteProduct[] = site.billing.products): string {
  const found = product(id, products)
  return found ? formatHundredCredits(usdPerHundredCredits(found)) : PRICE_PENDING
}

const formatHundredCredits = (amount: number) =>
  `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function offerFacts(products: readonly SiteProduct[]) {
  const priced = products.filter(p => p.priceUsd > 0).sort((a, b) => a.priceUsd - b.priceUsd)
  const units = priced.map(usdPerHundredCredits)
  return {
    products,
    planFrom: priced.find((p): p is MembershipProduct => p.interval === 'month'),
    packFrom: priced.find(p => p.tier === 'pack'),
    hundredCreditsFrom: units.length ? formatHundredCredits(Math.min(...units)) : undefined,
    yearlySaving: yearlySavingOf(tierOffers(products)) ?? undefined,
  }
}

export type OfferFacts = ReturnType<typeof offerFacts>
export const baselineOffers = offerFacts(site.billing.products)
export const { planFrom, packFrom, yearlySaving, hundredCreditsFrom } = baselineOffers

// "save about 20% compared with paying monthly" (whole-dollar yearly prices, Owner 2026-11-21:
// 「约省 20%」); while plans differ, per plan: "save 20% … (Max saves 25%)" (offer.yearlySaving).
const about = (approx: boolean) => (approx ? 'about ' : '')
export function yearlyClaim({ pct, byTier }: YearlySaving): string {
  const base = byTier.filter(t => t.pct === pct)
  const more = byTier.filter(t => t.pct > pct).map(t => `${TIER_NAMES[t.tier]} saves ${about(t.about)}${t.pct}%`)
  return `save ${about(base.some(t => t.about))}${pct}% compared with paying monthly${more.length ? ` (${more.join(', ')})` : ''}`
}

// " On medium and large packs, active Pro members save 5%, and Max members 10%." from the
// listed M / L packs (each revision has its own member rate); empty when none is discounted.
const TIER_NAMES = { starter: 'Starter', pro: 'Pro', max: 'Max' } as const
export function memberPacksSentence(products: readonly SiteProduct[]): string {
  const off = memberPackOff(products)
  const parts = off ? MEMBERSHIP_TIERS.filter(t => off[t] > 0)
    .map((t, i) => i === 0 ? `active ${TIER_NAMES[t]} members save ${off[t]}%` : `${TIER_NAMES[t]} members ${off[t]}%`) : []
  if (parts.length === 0) return ''
  return ` On medium and large packs, ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}` : parts[0]}.`
}

export function planLabel(plan: OfferFacts['planFrom']) {
  if (!plan) return 'Monthly plan'
  const names = { starter: 'Starter', pro: 'Pro', max: 'Max' }
  return `${names[plan.tier]} plan, ${plan.credits} credits a month`
}

// One sentence on paid options, used by the home page, the generator page and FAQ answers.
export function plansSentence({ planFrom, packFrom } = baselineOffers): string {
  if (!planFrom) return packFrom ? `One-time credit packs start at ${usd(packFrom.priceUsd)}.` : 'Paid plans and one-time credit packs are coming soon.'
  const packs = packFrom ? `, or buy a one-time credit pack from ${usd(packFrom.priceUsd)}` : ''
  return `Plans start at ${usd(planFrom.priceUsd)} a month for ${planFrom.credits} credits${packs}.`
}

// --- The home page's two bills (DESIGN §6.9 item 6). The photographer's rates and the seconds
// a photo takes live in site.config.marketing; everything here is arithmetic on them. ---

const { photographer, photoSecondsApprox } = site.marketing

const times = (range: UsdRange, n: number): UsdRange => ({ low: range.low * n, high: range.high * n })

// "$50–$350"
export const usdRange = (range: UsdRange) => `${usd(range.low)}–${usd(range.high)}`

export const styledShotUsd = photographer.styledShotUsd
export const packshotUsd = photographer.packshotUsd
export const dayRateUsd = photographer.dayRateUsd
export const foodShootUsd = photographer.foodShootUsd
export const hotelProjectUsd = photographer.hotelProjectUsd
export const architecturalUsd = photographer.architecturalUsd
// Three styled shots, the whole quote: $150–$1,050 (retouching is in the shot price).
export const setShotsUsd = times(styledShotUsd, SET_PHOTOS)
export const quoteUsd: UsdRange = setShotsUsd

// "60": the one round figure for how long a photo takes (no ranges, no per-quality times).
export const photoSeconds = photoSecondsApprox
