import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

// The paywall's tier and pack materials and the purchase celebration are drawn only by the
// components below, none of which a public page renders before the paywall's own code has loaded
// (its sheet is a dynamic import; /pricing and the checkout return import the cards themselves).
// They used to sit in the shared body sheet, so every marketing page inlined them twice (the
// <style> ahead of the first picture and the RSC payload): 16 KB of the CSS a phone downloads
// before it can paint.
const SRC = fileURLToPath(new URL('..', import.meta.url))
const read = (path: string) => readFileSync(SRC + path, 'utf8')

const TIERS = [
  ...['tier-card.tsx', 'pack-card.tsx', 'pricing-plans.tsx', 'paywall-pickers.tsx', 'perk-list.tsx'].map((file) => 'core/billing/paywall/' + file),
  'core/billing/checkout-return/parts.tsx',
  'core/billing/checkout-return/celebration/celebration.tsx',
]
const CELEBRATION = ['core/billing/checkout-return/parts.tsx', 'core/billing/checkout-return/celebration/celebration.tsx']

describe('the public pages\' first sheet', () => {
  it('does not carry the paywall materials or the celebration', () => {
    const body = read('app/globals-body.css').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(body).not.toMatch(/tiers\.css/)
    expect(body).not.toMatch(/celebration\.css/)
  })

  it.each(TIERS)('%s brings the tier and pack materials itself', (file) => {
    expect(read(file)).toMatch(/^import ["'][./]*(?:paywall\/)?tiers\.css["']$/m)
  })

  it.each(CELEBRATION)('%s brings the celebration sheet itself', (file) => {
    expect(read(file)).toMatch(/^import ["'][./]*(?:celebration\/)?celebration\.css["']$/m)
  })
})
