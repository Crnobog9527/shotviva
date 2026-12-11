import { affiliateDefault } from '@/core/affiliate/defaults'
import { pricingV2 } from '@/core/public-env'
import { defineSite } from '@/core/config'

import { SITE_DOMAIN } from './domain'

export const site = defineSite({
  brand: {
    name: 'Shotviva',
    domain: SITE_DOMAIN,
    tagline: 'AI photo studio',
    // Owner 2026-11-05 (T19). Footer and legal pages read these, never a literal.
    legalName: 'Grayscale Luminary LLC',
    registeredIn: 'Wyoming, United States',
    address: { street: '75 E 3rd St', locality: 'Sheridan', region: 'WY', postalCode: '82801', country: 'United States' },
    contactEmail: 'support@shotviva.com',
    // Owner 2026-11-07 (spec #175): auth emails come from mail@, an alias of support@.
    authEmail: 'mail@shotviva.com',
    launchYear: 2026,
    countries: ['United States'],
    // The 512×512 app icon (the signed-off "S." mark), SEO launch handbook G8.
    logoPath: '/icons/icon-512.png',
    // Filled once the X / Instagram / Product Hunt / LinkedIn handles are claimed (建站规格 §1).
    sameAs: [],
    // 1200×630: a real phone photo and the same bag as a listing shot, the wordmark.
    shareImage: {
      path: '/og/shotviva.jpg',
      width: 1200,
      height: 630,
      alt: 'Shotviva: a real phone photo of a leather bag and the same bag as a white-background listing photo',
    },
  },
  // A disabled module 404s, leaves the sitemap, nav and pricing (ARCHITECTURE §2).
  modules: { image: true, video: false },
  // English + Simplified Chinese (Owner 2026-11-06). Chinese covers only the 14 core-path
  // pages of ARCHITECTURE §17; the wishlist and Graylum connect pages count with their steps.
  locales: {
    default: 'en',
    enabled: ['en', 'zh'],
    zhPaths: [
      '/',
      '/image-to-image-generator',
      // SEO inner pages (T44). Indexable in Chinese with hreflang pairs since SEO patch v5 (Owner
      // 2026-11-12); see indexing.zhIndexablePaths.
      '/commercial-photography',
      '/ai-restaurant-menu',
      // Owner 2026-12-03: both languages ship together, and the /zh twin is indexable with
      // hreflang pairs (Owner's call the same day; keyword-map row added 2026-12-03, shotviva-docs#204).
      '/hospitality-photography',
      '/pricing',
      // The wishlist's public page (Owner 2026-11-25), indexable in both languages.
      '/template-requests',
      // The accessibility statement (Owner 2026-12-10), indexable in both languages.
      '/accessibility',
      '/partners',
      '/partners/apply',
      '/partners/join',
      '/partners/enterprise',
      '/partners/terms',
      '/signup',
      '/login',
      '/reset',
      '/reset/update',
      '/generate',
      // Create's app shell (ARCHITECTURE §18.3), which the service worker keeps; noindex.
      '/app-shell/generate',
      '/generate/[templateId]',
      '/photos',
      '/photos/[jobId]',
      // Dense-text posters (ARCHITECTURE §5.3), invite-only and noindex like every app page.
      '/posters',
      '/posters/[templateId]',
      '/account',
      // The Purchases list's receipt / invoice redirect (T80), so /zh links reach it.
      '/account/purchases/[paymentId]/[document]',
      // The enterprise owner's console (ARCHITECTURE §6.5, card E4), so Chinese owners reach it.
      '/account/enterprise',
      '/account/enterprise/purchasing',
      '/account/enterprise/works',
      // An org's staff invite link (card E4); its links are built with /zh (ENTERPRISE_LINK_LOCALE).
      '/join/org/[token]',
      '/wishlist',
      '/wishlist/new',
      '/wishlist/mine',
      '/connect/graylum',
      '/connect/graylum/authorize',
      // The checkout return page (T43, noindex like every app page).
      '/checkout',
      // The blog (ARCHITECTURE §12.6): each post exists in the languages it was written in; a
      // /zh address without a Chinese post is a 404. Not in zhIndexablePaths: the blog decides
      // its own indexing per post (core/blog/seo.ts).
      '/blog',
      '/blog/[slug]',
      // A registered blog author's page (core/blog/authors.ts), indexed by the same rule.
      '/blog/author/[slug]',
      // The public gallery (T108), noindex in Chinese like the other inner pages.
      '/gallery',
      '/g/[jobId]',
      // A template's share page (Owner 2026-11-13), noindex in both languages.
      '/t/[templateId]',
      // A template collection share page (ARCHITECTURE §5.1g), noindex in both languages.
      '/s/t/[shareId]',
      // A shared work collection (Owner 2026-11-22), noindex in both languages.
      '/s/w/[shareId]',
    ],
    // Languages whose pages are not live yet but whose template covers can be prepared in the
    // admin ahead of launch (ARCHITECTURE §8.3, T87). Never shown on the site until launched.
    upcoming: ['ja'],
  },
  growth: { invite: { windowDays: 7, inviterRewardCap: 20 } },
  billing: {
    currency: 'usd',
    pricingVersion: pricingV2 ? 'v2' : undefined,
    // The signup gift's default (Owner 2026-11-27: 200); the admin setting signup_gift_credits wins.
    freeCredits: pricingV2 ? 200 : 6,
    // The nine products, prices final (Owner 2026-11-05, ARCHITECTURE §6.2). Credits and days
    // also live in the products table for apply_purchase; tests/db/stripe-catalog.test.ts keeps
    // them equal. Stripe Prices are looked up by lookup_key, never stored here.
    products: [
      { id: 'starter_monthly', tier: 'starter', interval: 'month', credits: pricingV2 ? 1990 : 50, paidDays: 30, priceUsd: 19.9 },
      { id: 'starter_yearly', tier: 'starter', interval: 'year', credits: pricingV2 ? 23880 : 600, paidDays: 365, priceUsd: pricingV2 ? 191.04 : 191 },
      { id: 'pro_monthly', tier: 'pro', interval: 'month', credits: pricingV2 ? 6000 : 135, paidDays: 30, priceUsd: 49.9 },
      { id: 'pro_yearly', tier: 'pro', interval: 'year', credits: pricingV2 ? 72000 : 1620, paidDays: 365, priceUsd: pricingV2 ? 479.04 : 479 },
      { id: 'max_monthly', tier: 'max', interval: 'month', credits: pricingV2 ? 14000 : 280, paidDays: 30, priceUsd: 99 },
      { id: 'max_yearly', tier: 'max', interval: 'year', credits: pricingV2 ? 168000 : 3360, paidDays: 365, priceUsd: pricingV2 ? 891 : 713 },
      // Packs: anyone can buy them, they never change paid_until.
      { id: 'pack_s', tier: 'pack', interval: null, credits: pricingV2 ? 990 : 20, paidDays: null, priceUsd: 9.9 },
      { id: 'pack_m', tier: 'pack', interval: null, credits: pricingV2 ? 2490 : 55, paidDays: null, priceUsd: 24.9 },
      { id: 'pack_l', tier: 'pack', interval: null, credits: pricingV2 ? 4990 : 115, paidDays: null, priceUsd: 49.9 },
    ],
    channels: { primary: 'stripe', fallback: 'waffo' },
  },
  // The China region manager enterprise customers agree the exchange rate and the transfer with
  // (Owner 2026-11-22, verbatim). Shown on /account/enterprise/purchasing only.
  enterprise: {
    transferContact: { name: 'Simon Lee', email: 'simonlee@shotviva.com', wechat: 'crnobogkin' },
  },
  partners: {
    graylum: {
      // Graylum production (apex and www) and staging (the domain bound to Graylum's staging
      // Vercel project). The first entry is the "back to Graylum" link on the connect page.
      returnToHosts: ['graylum.com', 'www.graylum.com', 'app.graylum.com', 'auth-staging.graylum.com'],
      connectCallbackPath: '/api/connectors/shotviva/callback',
      // Hosts Graylum serves reference images from, matched exactly: www.graylum.com (production)
      // and auth-staging.graylum.com (staging), confirmed 2026-11-13; the first two are kept.
      // app.graylum.com (folded into www) is kept as a fallback while Graylum switches domains (2026-11-22).
      imageHosts: ['graylum.com', 'staging.graylum.com', 'www.graylum.com', 'app.graylum.com', 'auth-staging.graylum.com'],
    },
  },
  // Shotviva has a public gallery; it stays closed until the Owner opens it in the admin (§9).
  gallery: { enabled: true },
  // Template wishlist (ARCHITECTURE §15): true means this site has the feature. Whether it is
  // open is the admin switch on /admin/features (system_settings wishlist_enabled, default
  // off, §15.6 T62); while closed the tab bar has three tabs and /wishlist, /api/wishlist and
  // /admin/requests 404. Preview deployments can also open it with FEATURE_WISHLIST_PREVIEW=on.
  features: { wishlist: true, affiliate: affiliateDefault },
  indexing: {
    // The two T44 landing pages are in the keyword map CSV (第一批 第 2 周). The four legal pages
    // are indexable too (Owner's SEO launch handbook, PATCH v3 G7, 2026-11-10): they answer 200,
    // and payment reviewers and AI answers cite them.
    indexablePaths: [
      '/',
      '/image-to-image-generator',
      '/commercial-photography',
      '/ai-restaurant-menu',
      // SEO launch handbook 04-P1 (Owner 2026-11-13), English only.
      '/transparent-background',
      // Hospitality plan (2026-11-29). The /zh twin (2026-12-03) is indexable too.
      '/hospitality-photography',
      '/pricing',
      // The wishlist's public page (Owner 2026-11-25 SEO plan: "custom ai photo template"). Left
      // out of both sitemaps and noindex while the wishlist is switched off (template-requests-gate).
      '/template-requests',
      '/terms',
      '/privacy',
      '/refund-policy',
      '/acceptable-use',
      // The accessibility statement (Owner 2026-12-10): footer-linked like the legal pages.
      '/accessibility',
    ],
    // The Vercel project's production address (ARCHITECTURE §12.0).
    canonicalRedirectHosts: ['shotviva.vercel.app'],
    // seo资料/Shotviva 页面与主词映射（中文口径）.csv: the indexable /zh pages. The two vertical
    // pages joined on 2026-11-12 (SEO patch v5 item 1, Owner): each English vertical and its /zh
    // twin carry hreflang to each other. /hospitality-photography joined on 2026-12-03 (Owner:
    // "中文酒店页现在就放开收录，加上互指"); its keyword-map row followed the same day (shotviva-docs#204).
    zhIndexablePaths: ['/', '/image-to-image-generator', '/commercial-photography', '/ai-restaurant-menu', '/hospitality-photography', '/pricing', '/template-requests', '/accessibility'],
  },
  // The home page's two bills (DESIGN §6.9 item 6), Owner 2026-11-06: styled product photos
  // $50–$350 per image (Shopify, "Product photography pricing", Jan 2026); white-background
  // packshots $15–$90 (ProShot Media, ProductPhotography.com, soona, Lars Miller Media price
  // pages, read 2026-11-06). Develop time is one round figure, "about 30 seconds", for every
  // quality (Owner 2026-11-21, was 60 from 2026-11-06; real runs are about 30 s). T44, sources read
  // 2026-11-06 (side-session-notes landing-fact-sources): a studio day $500–$3,000 (Shopify,
  // Jan 2026). A US food photography session $300–$2,500 (Owner 2026-11-22, same figure as the
  // blog): FoodShot's guide, Mar 2026, $300–$2,500 a session with styling, props and licensing
  // often 40–60% extra; PricingLink, Apr 2025, a half day $800–$2,500+. Jobbers was dropped: its
  // figure could not be verified.
  marketing: {
    photographer: {
      styledShotUsd: { low: 50, high: 350 },
      packshotUsd: { low: 15, high: 90 },
      dayRateUsd: { low: 500, high: 3000 },
      foodShootUsd: { low: 300, high: 2500 },
      // Hospitality page (Owner 2026-11-29: no product-photography rate for hotels), read 2026-11-29:
      // one hotel photographer's guide, "most hotel photography projects fall between $3,000 and
      // $10,000+" (chrisleary.photography, 2026/04, undated; the high end is open); Thumbtack's national
      // average for an architectural photographer $185-$343 (updated 2026-10-28; architectural photographers shoot homes and businesses).
      hotelProjectUsd: { low: 3000, high: 10000 },
      architecturalUsd: { low: 185, high: 343 },
    },
    photoSecondsApprox: 30,
    examplePhotoCredits: { product: 74, menu: 74, poster: 45 },
  },
})
