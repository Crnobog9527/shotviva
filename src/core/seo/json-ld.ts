import { type SiteProduct, type PostalAddress, type SiteConfig } from '../config'
import { faqLinkGap, type AnswerSteps, type FaqItem } from '../content/page-content'
import type { Locale } from '../i18n/locales'
import { localizePath, matchesPaths } from '../i18n/paths'
import { absoluteUrl, siteOrigin } from './site-url'

// Schema.org builders (建站规格 R7). All numbers come from the site config (G3).
type JsonLd = Record<string, unknown>

// The free offer's public wording belongs to the site (e.g. "3 free Standard images");
// without one it falls back to the raw credit count.
const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

// The name a visitor reads ("Starter Monthly", "Credit Pack, 990 credits"), never the internal
// product id (SEO launch handbook G10).
function offerName(product: { tier: string; interval: 'month' | 'year' | null; credits: number }): string {
  if (product.interval === null) return `Credit Pack, ${product.credits.toLocaleString('en-US')} credits`
  return `${capitalize(product.tier)} ${product.interval === 'month' ? 'Monthly' : 'Yearly'}`
}

function offers(site: SiteConfig, products: readonly SiteProduct[], freeOffer?: string): JsonLd[] {
  const currency = site.billing.currency.toUpperCase()
  const free = {
    '@type': 'Offer',
    name: 'Free',
    description: freeOffer ?? `${site.billing.freeCredits} free credits`,
    price: '0',
    priceCurrency: currency,
  }
  // Undecided prices are left out rather than published as 0.
  const paid = products.filter(p => p.priceUsd > 0).map((product) => ({
    '@type': 'Offer',
    name: offerName(product),
    description: `${product.credits} credits`,
    price: product.priceUsd.toFixed(2),
    priceCurrency: currency,
  }))
  return [free, ...paid]
}

export function softwareApplicationLd(
  site: SiteConfig,
  page: { path: string; title: string; description: string },
  products: readonly SiteProduct[],
  freeOffer?: string,
): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: site.brand.name,
    url: absoluteUrl(site, page.path),
    description: page.description,
    applicationCategory: 'DesignApplication',
    operatingSystem: 'Web',
    offers: offers(site, products, freeOffer),
  }
}

function postalAddressLd(address: PostalAddress): JsonLd {
  return {
    '@type': 'PostalAddress',
    streetAddress: address.street,
    addressLocality: address.locality,
    addressRegion: address.region,
    postalCode: address.postalCode,
    addressCountry: address.country,
  }
}

export function organizationLd(site: SiteConfig): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.brand.name,
    legalName: site.brand.legalName,
    url: `${siteOrigin(site)}/`,
    logo: absoluteUrl(site, site.brand.logoPath),
    email: site.brand.contactEmail,
    address: postalAddressLd(site.brand.address),
    // Only claimed accounts (SEO patch v5 item 6); with none, no sameAs at all, never [] or "".
    ...(site.brand.sameAs.length > 0 ? { sameAs: [...site.brand.sameAs] } : {}),
  }
}

// Escape the content inside the Answer's HTML separately from the outer JSON-LD script.
function escapeHtml(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export function faqPageLd(site: SiteConfig, locale: Locale, faq: readonly FaqItem[], isLinkEnabled: (href: string) => boolean = () => true) {
  function answerText({ answer, link }: FaqItem) {
    if (!link || !isLinkEnabled(link.href)) return answer
    const path = matchesPaths(link.href, site.locales.zhPaths) ? localizePath(link.href, locale) : link.href
    const url = escapeHtml(absoluteUrl(site, path))
    return `${escapeHtml(answer)}${faqLinkGap(answer)}<a href="${url}">${escapeHtml(link.anchor)}</a>`
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: answerText(item) },
    })),
  }
}

// The page's question-and-steps block (SEO request #08), word for word as shown: the H2 is the
// name, its first sentence the description, each list item a step.
export function howToLd(steps: AnswerSteps): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: steps.heading,
    description: steps.answer,
    step: steps.items.map((text, i) => ({ '@type': 'HowToStep', position: i + 1, name: text, text })),
  }
}

export type Crumb = { name: string; path: string }

export function breadcrumbListLd(site: SiteConfig, crumbs: readonly Crumb[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.name,
      item: absoluteUrl(site, crumb.path),
    })),
  }
}

// Escapes "<" so content can never close the script tag (Next.js JSON-LD guide).
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
