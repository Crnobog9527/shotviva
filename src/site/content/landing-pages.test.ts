import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import type { ContentPage, ImageRef } from '@/core/content'

import { site } from '../site.config'
import { contentPagesIn } from './localized'
import { aiRestaurantMenu } from './pages/ai-restaurant-menu'
import { commercialPhotography } from './pages/commercial-photography'
import { PLATFORM_SPECS } from './platform-specs'
import { RELATED_BLOG_POSTS } from './shared'
import { zhCommercialPhotography } from './zh/pages/commercial-photography'
import { zhAiRestaurantMenu } from './zh/pages/ai-restaurant-menu'
import { zhHomePage } from './zh/home'

// Every picture a landing page shows: the hero pair, the shoot and the edit cases.
function caseImagesOf(page: ContentPage): ImageRef[] {
  const { hero, landing } = page
  const shoot = landing.shoot ? [landing.shoot.phone.image, ...landing.shoot.results.map((result) => result.image)] : []
  const edits = landing.edits?.items.flatMap((item) => [item.before, item.after, ...(item.reference ? [item.reference] : [])]) ?? []
  return [hero.before, hero.after, ...shoot, ...edits]
}

function expectCaseFile(image: ImageRef) {
  // The hospitality page reuses the home hotel block's four real pairs (public/home/hotel-*).
  expect(image.src).toMatch(/^\/(cases|home)\/[a-z0-9-]+\.webp$/)
  expect(image.alt).toMatch(/^(Real example: |真实案例：|Real phone photo: |真实手机照：)/)
  const file = join(process.cwd(), 'public', image.src)
  expect(existsSync(file)).toBe(true)
  expect(statSync(file).size).toBeLessThanOrEqual(150_000)
}

// The three SEO landing pages (T44, design/comps-v3-b/landing.html, ARCHITECTURE §12, §17).
describe('landing pages', () => {
  // The three launch verticals exist in both languages, indexable in Chinese too (SEO patch v5);
  // /transparent-background (04-P1) is English only: no Chinese keyword-map row, no /zh path.
  it('exist in both languages, except the English-only /transparent-background', () => {
    const slugs = (locale: 'en' | 'zh') => contentPagesIn(locale).map((page) => page.slug)
    const bilingual = ['image-to-image-generator', 'commercial-photography', 'ai-restaurant-menu', 'hospitality-photography']
    expect(slugs('en')).toEqual([...bilingual.slice(0, 3), 'transparent-background', 'hospitality-photography'])
    expect(slugs('zh')).toEqual(bilingual)
    for (const slug of slugs('en')) expect(site.indexing.indexablePaths).toContain(`/${slug}`)
    for (const slug of bilingual) {
      expect(site.locales.zhPaths).toContain(`/${slug}`)
      expect(site.indexing.zhIndexablePaths).toContain(`/${slug}`)
    }
    expect(site.locales.zhPaths).not.toContain('/transparent-background')
    expect(site.indexing.zhIndexablePaths).not.toContain('/transparent-background')
  })

  // Owner 2026-11-11: the inner pages show their own cases (public/cases), every case picture a
  // real file of at most 150 KB, as small as the mainland needs. Since 2026-11-25 the English
  // /commercial-photography shows the tote set again, as its own compressed copies in public/cases.
  it('show their own case pictures, each a file of at most 150 KB', () => {
    for (const page of [...contentPagesIn('en'), ...contentPagesIn('zh')]) {
      const images = caseImagesOf(page)
      expect(images.length).toBeGreaterThan(2)
      for (const image of images) expectCaseFile(image)
    }
  })

  it('links back home with the R8 anchor, 2–3 related pages, then Pricing (gap audit B10) or a live post', () => {
    for (const page of [...contentPagesIn('en'), ...contentPagesIn('zh')]) {
      const inner = page.related.slice(0, -1)
      expect(inner.length).toBeGreaterThanOrEqual(2)
      expect(inner.length).toBeLessThanOrEqual(3)
      expect(inner.some((link) => link.href === '/')).toBe(true)
      expect(['/pricing', ...RELATED_BLOG_POSTS]).toContain(page.related.at(-1)?.href)
    }
  })

  it('quotes the platforms\' published figures from platform-specs.ts, with a source note', () => {
    // The menu pages' figures sit in their one size table (SEO request #08), the others' in the cards.
    const facts = (page: ContentPage) => [...page.facts.map((fact) => `${fact.label} ${fact.value}`), page.landing.factsTable?.intro ?? '', ...(page.landing.factsTable?.table.rows.flat() ?? [])].join(' ')
    expect(facts(commercialPhotography)).toContain(`${PLATFORM_SPECS.amazon.zoomPx.toLocaleString('en-US')} px`)
    expect(facts(commercialPhotography)).toContain('2,000 px')
    expect(facts(commercialPhotography)).toContain('2,048 × 2,048 px')
    expect(facts(aiRestaurantMenu)).toContain('1,400 × 800 px')
    expect(facts(aiRestaurantMenu)).toContain('550 × 440 px')
    expect(facts(zhAiRestaurantMenu)).toContain('1,400 × 800 px')
    for (const page of [commercialPhotography, aiRestaurantMenu]) expect(page.landing.factsNote).toMatch(/November 2026/)
  })

  it('bills the menu from config: a $300–$2,500 shoot against 10 dishes at Standard', () => {
    const { photographer, site: us } = aiRestaurantMenu.costBills
    expect(photographer.total.amount).toBe('$300–$2,500')
    expect(photographer.fine).not.toMatch(/Jobbers|half.day/i)
    expect(photographer.lines.map((line) => line.label).join(' ')).not.toMatch(/retouch/i)
    expect(us.lines.map((line) => line.value)).toEqual(['$19.90', 'One phone photo per dish', 'Menu photos, delivery listings and promo posters'])
    expect(us.total.when).toBe(`about ${site.marketing.photoSecondsApprox} seconds a photo`)
  })

  it('never claims a marketplace or delivery app allows AI photos', () => {
    for (const page of [commercialPhotography, aiRestaurantMenu]) {
      // The questions are the user's own words; the claims are in the answers and the facts.
      const text = [...page.faq.map((item) => item.answer), ...page.facts.map((fact) => fact.value)].join(' ')
      expect(text).not.toMatch(/(allowed|approved|accepted) (on|by) (Amazon|Etsy|DoorDash|Uber Eats|Grubhub)/i)
      expect(text).toMatch(/check/i)
    }
  })
})

describe('the /zh pages', () => {
  // Owner 2026-11-25: the tote and the Western steak are the English pages' cases; /zh keeps
  // its own (the sneaker, Chinese dishes), so no /zh page or the /zh home may show them.
  it('keep the English-only tote and steak cases off every /zh page', () => {
    for (const page of [...contentPagesIn('zh'), zhHomePage]) {
      const json = JSON.stringify(page)
      expect(json).not.toMatch(/\/cases\/(bag-|menu-steak-)/)
    }
  })
})

describe('the AI restaurant menu page', () => {
  // Owner 2026-11-11: the menu page shows a real dish, never a picture marked as illustrative,
  // and the poster in the shoot is the one in the page's language.
  it('shows the menu dishes without an illustrative label, the poster in each language', () => {
    for (const page of [aiRestaurantMenu, zhAiRestaurantMenu]) {
      const text = [page.hero.caption, ...caseImagesOf(page).map((image) => image.alt)].join(' ')
      expect(text).not.toMatch(/illustrative|示意/i)
    }
    expect(aiRestaurantMenu.landing.shoot?.results[2].image.src).toBe('/cases/menu-finesteak-poster-en.webp')
    expect(zhAiRestaurantMenu.landing.shoot?.results[2].image.src).toBe('/cases/menu-frog-poster-zh.webp')
  })
})

describe('the commercial photography page', () => {
  it('shows three white-background cases, the cut-outs over a checkerboard, in both languages', () => {
    for (const page of [commercialPhotography, zhCommercialPhotography]) {
      const items = page.landing.edits?.items ?? []
      expect(items.map((item) => item.after.src)).toEqual(['/cases/white-speaker-after.webp', '/cases/white-dress-after.webp', '/cases/white-hair-after.webp'])
      expect(items.map((item) => Boolean(item.transparent))).toEqual([true, false, true])
    }
  })
})

describe('landing page related block', () => {
  // SEO request #06 (Owner 2026-12-14): the menu pages close with the food photography guide.
  it('closes the menu pages with the food photography guide in both languages', () => {
    expect(aiRestaurantMenu.related.at(-1)).toMatchObject({ href: '/blog/how-to-photograph-food', anchor: 'How to photograph food' })
    expect(zhAiRestaurantMenu.related.at(-1)).toMatchObject({ href: '/blog/how-to-photograph-food', anchor: '美食怎么拍' })
    for (const page of [...contentPagesIn('en'), ...contentPagesIn('zh')]) {
      if (page.slug !== 'ai-restaurant-menu') expect(page.related.at(-1)?.href).toBe('/pricing')
    }
  })
})
