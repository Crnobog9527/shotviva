import type { PaymentChannel, SiteProduct } from '@/core/config'
import type { ContentPage, FaqItem, FooterLink, HomePage } from '@/core/content'
import type { TemplateRequestsText } from '@/core/content/template-requests'
import type { Locale } from '@/core/i18n'

import { homePage, makeHomePage } from './home'
import { FreeImagesLabel, offerFacts, type OfferFacts } from './offer'
import { accessibilityPage, contactLink, footerLinks } from './legal'
import { aiRestaurantMenu, makeAiRestaurantMenu } from './pages/ai-restaurant-menu'
import { commercialPhotography, makeCommercialPhotography } from './pages/commercial-photography'
import { hospitalityPhotography, makeHospitalityPhotography } from './pages/hospitality-photography'
import { imageToImageGenerator, makeImageToImageGenerator } from './pages/image-to-image-generator'
import { makeTransparentBackground, transparentBackground } from './pages/transparent-background'
import { makePricingPage, pricingPage, type PricingContent } from './pricing'
import { templateRequestsPage } from './template-requests'
import { zhAccessibilityPage } from './zh/accessibility'
import { zhHomePage, makeZhHomePage } from './zh/home'
import { zhAiRestaurantMenu, makeZhAiRestaurantMenu } from './zh/pages/ai-restaurant-menu'
import { zhCommercialPhotography, makeZhCommercialPhotography } from './zh/pages/commercial-photography'
import { zhHospitalityPhotography, makeZhHospitalityPhotography } from './zh/pages/hospitality-photography'
import { zhImageToImageGenerator, makeZhImageToImageGenerator } from './zh/pages/image-to-image-generator'
import { zhFreeImages } from './zh/offer'
import { zhTemplateRequestsPage } from './zh/template-requests'
import { ALIPAY_QUESTION, ZH_WECHAT_PAY_FAQ, makeZhPricingPage, zhPricingPage } from './zh/pricing'

// Marketing copy per language (ARCHITECTURE §17: body copy lives in site/content by language).
// Every SEO page has a Chinese text (ARCHITECTURE §17); only those in site.indexing are indexable.

const HOME: Record<Locale, HomePage> = { en: homePage, zh: zhHomePage }
const PRICING: Record<Locale, PricingContent> = { en: pricingPage, zh: zhPricingPage }
const INNER = {
  en: [
    [imageToImageGenerator, makeImageToImageGenerator], [commercialPhotography, makeCommercialPhotography], [aiRestaurantMenu, makeAiRestaurantMenu],
    // English only (04-P1): no Chinese keyword-map row, so no /zh version.
    [transparentBackground, makeTransparentBackground],
    // Both languages since 2026-12-03 (Owner: every marketing page ships in English and Chinese);
    // the /zh twin is indexable with hreflang pairs (Owner 2026-12-03).
    [hospitalityPhotography, makeHospitalityPhotography],
  ],
  zh: [
    [zhImageToImageGenerator, makeZhImageToImageGenerator], [zhCommercialPhotography, makeZhCommercialPhotography], [zhAiRestaurantMenu, makeZhAiRestaurantMenu],
    [zhHospitalityPhotography, makeZhHospitalityPhotography],
  ],
} as const satisfies Record<Locale, readonly (readonly [ContentPage, (offers: OfferFacts) => ContentPage])[]>

// Legal pages stay English, but their link labels follow the page (建站规格 §6.1 rule 3).
// Contact is a mailto, keyed by its address below.
const ZH_LEGAL_LABELS: Record<string, string> = {
  '/terms': '服务条款',
  '/privacy': '隐私政策',
  '/refund-policy': '退款政策',
  '/acceptable-use': '使用规范',
  '/accessibility': zhAccessibilityPage.label,
  [contactLink.href]: '联系我们',
}

export function homePageIn(locale: Locale, products?: readonly SiteProduct[]): HomePage {
  if (!products) return HOME[locale]
  return locale === 'zh' ? makeZhHomePage(offerFacts(products)) : makeHomePage(offerFacts(products))
}
// /template-requests (Owner 2026-11-25), both languages.
export function templateRequestsPageIn(locale: Locale): TemplateRequestsText {
  return locale === 'zh' ? zhTemplateRequestsPage : templateRequestsPage
}
export function pricingPageIn(locale: Locale, products?: readonly SiteProduct[]): PricingContent {
  if (!products) return PRICING[locale]
  return locale === 'zh' ? makeZhPricingPage(products) : makePricingPage(products)
}
// /pricing's FAQ for the live channel (on Waffo a card plan is cancelled from the account page).
// With STRIPE_WECHAT_PAY on (T73, Stripe only) the zh Alipay answer names WeChat Pay too and
// says the wallet is picked on the checkout page; off, it is the pre-T73 text.
export function pricingFaqIn(locale: Locale, channel: PaymentChannel, wechatPay = false, page = PRICING[locale]): readonly FaqItem[] {
  if (channel === 'waffo') return page.waffo.faq
  if (!wechatPay) return page.faq
  return page.faq.map((item) => (item.question === ALIPAY_QUESTION ? ZH_WECHAT_PAY_FAQ : item))
}

// The signup gift on its own (the generator's gift line, the sign-up sheet, JSON-LD's free
// offer), a marker for fillCredits like the page copy: "Up to 6 free Standard images".
export const freeImagesIn = (locale: Locale): string => (locale === 'zh' ? zhFreeImages : FreeImagesLabel)

export function contentPagesIn(locale: Locale, products?: readonly SiteProduct[]): readonly ContentPage[] {
  const offers = products && offerFacts(products)
  return INNER[locale].map(([page, make]) => offers ? make(offers) : page)
}

export function findContentPageIn(slug: string, locale: Locale, products?: readonly SiteProduct[]): ContentPage | undefined {
  const entry = INNER[locale].find(([page]) => page.slug === slug)
  return products ? entry?.[1](offerFacts(products)) : entry?.[0]
}

// /accessibility (Owner 2026-12-10), both languages.
export const accessibilityPageIn = (locale: Locale) => (locale === 'zh' ? zhAccessibilityPage : accessibilityPage)

export function footerLinksIn(locale: Locale): readonly FooterLink[] {
  if (locale === 'en') return footerLinks
  return footerLinks.map((link) => ({ ...link, label: ZH_LEGAL_LABELS[link.href] ?? link.label }))
}
