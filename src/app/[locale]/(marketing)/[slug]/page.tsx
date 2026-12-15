import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ContentPageView, pageGate, pagePath, type ContentPage } from '@/core/content'
import { isLocale, localizePath, type Locale } from '@/core/i18n'
import { ClientMessages, currentLocale } from '@/core/i18n/server'
import {
  JsonLdScript,
  breadcrumbListLd,
  faqPageLd,
  howToLd,
  isGateOpen,
  pageMetadata,
  softwareApplicationLd,
} from '@/core/seo'
import { cachedWebCatalogue } from '@/core/templates/cached-catalogue'
import { openingCovers } from '@/core/templates/cover-ratio'
import { cachedPublicSeries } from '@/core/templates/public-series'
import { isWishlistEnabled } from '@/core/wishlist'
import { homePanelTemplates } from '@/modules/image/marketing'
import { contentPagesIn, creditFacts, featuredSections, fillCredits, findContentPageIn, freeImagesIn, homePageIn, isLinkEnabled, offersShownIn } from '@/site/content'
import { displayProducts } from '@/site/billing/display-products'
import { signupGiftCreditsForSite } from '@/site/billing/signup-gift'
import { site } from '@/site/site.config'

import { HomeGeneratorSlot } from '../home-generator-slot'
import { liveHero } from '../home-hero-live'
import { ROUTE_MESSAGES } from '../../client-message-keys'

// Every inner SEO page renders through this one route (ARCHITECTURE §12), in each language
// that has a text for it (site/content/localized.ts; Chinese only for the zh keyword map).
// The App Shell is static: unknown slugs resolve before streaming, so they get a real 404
// instead of a streamed soft 404. Only the generator's visitor half (the session) streams in
// at request time, behind its Suspense boundary.
export const ensureStatic = 'shell'

const isEnabled = (page: ContentPage) => isGateOpen(site, pagePath(page), [pageGate(page)])

// Cache Components rejects an empty list; a site with every content page switched off
// prerenders one placeholder slug that resolves to 404 (findContentPage never matches it).
const NO_PAGES = [{ slug: '__no-content-pages__' }]

export function generateStaticParams({ params }: { params: { locale: string } }) {
  const locale: Locale = isLocale(params.locale) ? params.locale : 'en'
  const slugs = contentPagesIn(locale).filter(isEnabled).map((page) => ({ slug: page.slug }))
  return slugs.length > 0 ? slugs : NO_PAGES
}

// The page's copy with "from N credits" and the image counts filled from the live catalogue
// (建站规格 G3, G4), and the signup gift from its setting (2008).
async function load(params: Promise<{ slug: string }>) {
  const locale = await currentLocale()
  const slug = (await params).slug
  const [products, live, series, wishlistOpen, gift] = await Promise.all([displayProducts(), cachedWebCatalogue(locale), cachedPublicSeries(locale), isWishlistEnabled(site), signupGiftCreditsForSite()])
  const found = findContentPageIn(slug, locale, products)
  if (!found || !isEnabled(found)) notFound()
  const facts = creditFacts(live, gift)
  return { locale, live, series, products, wishlistOpen, page: fillCredits(found, facts), free: fillCredits(freeImagesIn(locale), facts) }
}

// A page whose first screen follows a template's live covers (landing.liveHero, Owner 2026-11-25):
// that pair, or null (the page's own pictures) when the template is not live.
function pageLiveHero(page: ContentPage, live: Parameters<typeof liveHero>[2]) {
  const pair = page.landing.liveHero
  return pair ? liveHero([pair], pair.caption, live) : null
}

// The page's template sections, and the template its generator opens on: the one the page names
// (e.g. the cut-out one) while it is live, else the first of its templates.
function pageSections(page: ContentPage, live: Parameters<typeof featuredSections>[0], series: Parameters<typeof featuredSections>[2]) {
  const config = page.landing.templates
  const { defaultId: firstFeatured, ...sections } = featuredSections(live, config?.categoryKeys, series, config?.source, config?.defaultId)
  const wanted = config?.defaultId
  return { sections, defaultId: wanted && live.some((template) => template.id === wanted) ? wanted : firstFeatured }
}

export async function generateMetadata({ params }: PageProps<'/[locale]/[slug]'>): Promise<Metadata> {
  const { locale, page } = await load(params)
  return pageMetadata(site, { ...pageGate(page), title: page.title, description: page.description }, locale)
}

export default async function ContentRoute({ params }: PageProps<'/[locale]/[slug]'>) {
  const { locale, live, series, products, wishlistOpen, page, free } = await load(params)
  const path = pagePath(page)
  const crumbs = [
    { name: homePageIn(locale).label, path: '/' },
    { name: page.label, path },
  ]
  const meta = { path: localizePath(path, locale), title: page.title, description: page.description }
  const ldCrumbs = crumbs.map((crumb) => ({ ...crumb, path: localizePath(crumb.path, locale) }))
  const ld = [breadcrumbListLd(site, ldCrumbs), faqPageLd(site, locale, page.faq, isLinkEnabled)]
  if (page.landing.steps) ld.push(howToLd(page.landing.steps))
  // Offers: only the plans and packs this page's copy shows, price and credits (03-S2).
  if (page.module) ld.push(softwareApplicationLd(site, meta, offersShownIn(page, products), free))
  // The page's own categories' featured templates; the generator opens on the first of them.
  const { sections, defaultId } = pageSections(page, live, series)
  // As on home: the panel's opening template and rail in the page, the picker's catalogue on demand.
  const { templates, opening } = homePanelTemplates(live, defaultId)
  const [initialCovers, livePair] = await Promise.all([openingCovers(opening), pageLiveHero(page, live)])
  const shown = livePair ? { ...page, hero: { ...page.hero, ...livePair } } : page
  const generator = (
    <HomeGeneratorSlot templates={templates} catalogue={{ locale }} defaultId={opening?.id ?? null} homePath={localizePath(path, locale)} freeImages={free} initialCovers={initialCovers} />
  )
  return (
    <ClientMessages keys={ROUTE_MESSAGES.generator}>
      <>
        <JsonLdScript data={ld} />
        <ContentPageView page={shown} isLinkEnabled={isLinkEnabled} templates={sections} generator={generator} requestLink={wishlistOpen} />
      </>
    </ClientMessages>
  )
}
