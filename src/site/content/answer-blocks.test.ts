import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'

import type { ContentPage } from '@/core/content'
import { AnswerStepsSection } from '@/core/content/blocks/answer-steps'
import { FactCards } from '@/core/content/blocks/home-sections'
import { faqPageLd, howToLd } from '@/core/seo'

import { aiRestaurantMenu } from './pages/ai-restaurant-menu'
import { transparentBackground } from './pages/transparent-background'
import { PLATFORM_SPECS_CHECKED } from './platform-specs'
import { zhAiRestaurantMenu } from './zh/pages/ai-restaurant-menu'

// SEO request #08 (Owner g-shotviva#700): a question, its answer in the first sentence and three
// steps; one size table per page; the fact cards under it without pixel figures.
const pages: [string, ContentPage][] = [
  ['/ai-restaurant-menu', aiRestaurantMenu],
  ['/zh/ai-restaurant-menu', zhAiRestaurantMenu],
  ['/transparent-background', transparentBackground],
]

describe.each(pages)('%s answer blocks', (_path, page) => {
  const { steps, factsTable } = page.landing

  it('has a question H2, a one-sentence answer and three steps, published as HowTo with the same words', () => {
    expect(steps).toBeDefined()
    if (!steps) return
    expect(steps.heading).toMatch(/[?？]$/)
    const html = renderToStaticMarkup(createElement(AnswerStepsSection, { steps }))
    expect(html).toContain(`<h2 class="mk-h2" id="howto-h">${steps.heading}</h2>`)
    expect(html.match(/<li>/g)).toHaveLength(3)
    const ld = howToLd(steps) as { name: string; description: string; step: { text: string; position: number }[] }
    expect(ld.name).toBe(steps.heading)
    expect(ld.description).toBe(steps.answer)
    expect(ld.step.map((step) => step.text)).toEqual([...steps.items])
    expect(ld.step.map((step) => step.position)).toEqual([1, 2, 3])
  })

  it('shows one real size table, dated, and fact cards without pixel figures', () => {
    expect(factsTable).toBeDefined()
    if (!factsTable) return
    const html = renderToStaticMarkup(createElement(FactCards, { facts: page.facts, heading: 'h', note: page.landing.factsNote, sizes: factsTable }))
    expect(html.match(/<table>/g)).toHaveLength(1)
    expect(factsTable.table.caption).toMatch(new RegExp(`${PLATFORM_SPECS_CHECKED.en}|${PLATFORM_SPECS_CHECKED.zh}`))
    expect(factsTable.intro).toMatch(/\d px/)
    for (const fact of page.facts) expect(`${fact.label} ${fact.value}`).not.toMatch(/\bpx\b/)
  })

  it('publishes each FAQ answer word for word as the page shows it', () => {
    const ld = faqPageLd(page.faq) as { mainEntity: { acceptedAnswer: { text: string } }[] }
    expect(ld.mainEntity.map((entry) => entry.acceptedAnswer.text)).toEqual(page.faq.map((item) => item.answer))
  })
})

describe('the menu page after SEO request #08', () => {
  it('keeps one size table: the reprint section is its H2 and paragraph only', () => {
    expect(aiRestaurantMenu.landing.compare).not.toHaveProperty('table')
    // The check date comes from platform-specs, never a hard-coded month.
    expect(aiRestaurantMenu.landing.factsNote).toContain(`checked ${PLATFORM_SPECS_CHECKED.en}`)
    expect(zhAiRestaurantMenu.landing.factsNote).toContain(`${PLATFORM_SPECS_CHECKED.zh}核对`)
  })
})

describe('the transparent background page after SEO request #08', () => {
  it('keeps the PNG vs white vs listing comparison table and every keyword phrase', () => {
    expect(transparentBackground.landing.compare?.heading).toBe('Transparent PNG vs White Background vs Listing Photo')
    expect(transparentBackground.landing.compare?.table?.rows).toHaveLength(3)
    const text = JSON.stringify(transparentBackground)
    for (const phrase of ['transparent picture maker', 'PNG transparent maker', 'transparent background maker', 'background transparent maker', 'transparent image creator']) {
      expect(text).toContain(phrase)
    }
  })
})
