import { defineSite, type SiteConfig } from '../config'

// Fixture for core tests: a generic template site, not Shotviva.
export function testSite(overrides: Partial<SiteConfig> = {}): SiteConfig {
  return {
    ...defineSite({
      brand: {
        name: 'Example',
        domain: 'example.com',
        tagline: 'Example tagline',
        legalName: 'Example LLC',
        registeredIn: 'Illinois, United States',
        address: { street: '1 Main St', locality: 'Springfield', region: 'IL', postalCode: '62701', country: 'United States' },
        contactEmail: 'hi@example.com',
        authEmail: 'mail@example.com',
        launchYear: 2026,
        countries: ['United States'],
        logoPath: '/logo.png',
        shareImage: { path: '/og.jpg', width: 1200, height: 630, alt: 'Example share card' },
        sameAs: [],
      },
      modules: { image: true, video: false },
      locales: { default: 'en', enabled: ['en', 'zh'], zhPaths: ['/', '/pricing', '/generate'] },
      growth: { invite: { windowDays: 3, inviterRewardCap: 8 } },
      billing: {
        currency: 'usd',
        freeCredits: 3,
        products: [
          { id: 'starter_monthly', tier: 'starter', interval: 'month', credits: 30, paidDays: 30, priceUsd: 0 },
          { id: 'pack_s', tier: 'pack', interval: null, credits: 120, paidDays: null, priceUsd: 49 },
        ],
        channels: { primary: 'stripe', fallback: 'waffo' },
      },
      partners: { graylum: { returnToHosts: [], connectCallbackPath: '/callback', imageHosts: [] } },
      gallery: { enabled: false },
      features: { affiliate: false, wishlist: false },
      indexing: {
        indexablePaths: ['/', '/image-to-image-generator', '/generate'],
        zhIndexablePaths: ['/'],
        canonicalRedirectHosts: ['example.vercel.app'],
      },
      marketing: {
        photographer: {
      styledShotUsd: { low: 50, high: 350 },
      packshotUsd: { low: 15, high: 90 },
      dayRateUsd: { low: 500, high: 3000 },
      foodShootUsd: { low: 300, high: 2500 },
      hotelProjectUsd: { low: 3000, high: 10000 },
      architecturalUsd: { low: 185, high: 343 },
    },
        photoSecondsApprox: 30,
    examplePhotoCredits: { product: 74, menu: 74, poster: 45 },
      },
    }),
    ...overrides,
  }
}

export function withImageOff(site: SiteConfig): SiteConfig {
  return { ...site, modules: { ...site.modules, image: false } }
}
