import { readdirSync, readFileSync } from 'node:fs'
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

  // A class or animation of either sheet used by any other file would lose its style wherever that
  // file renders without one of the importers above (the toasts' sv-toast-in once did, #1014).
  it.each([
    ['core/billing/paywall/tiers.css', TIERS],
    ['core/billing/checkout-return/celebration/celebration.css', CELEBRATION],
  ])('nothing outside its importers uses a name %s defines', (sheet, importers) => {
    const css = read(sheet).replace(/\/\*[\s\S]*?\*\//g, '')
    const names = new Set([
      ...[...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((match) => match[1]),
      ...[...css.matchAll(/\.([a-z][\w-]*)/g)].map((match) => match[1]),
    ])
    const users = sourceFiles(SRC).filter((file) => !importers.includes(file) && !file.endsWith('.test.ts') && !file.endsWith('.test.tsx'))
    const stray = users.flatMap((file) => {
      // Module paths ('./tier-card') are not class names. A name may be followed by `_`: Tailwind's
      // arbitrary values write a space that way (animate-[sv-toast-in_350ms_…]).
      const text = read(file).replace(/^(?:import|export)\b[^\n]*\bfrom\s+["'][^"']+["'];?$/gm, '')
      return [...names].filter((name) => new RegExp(`(?<![\\w-])${name}(?![A-Za-z0-9-])`).test(text)).map((name) => `${file}: ${name}`)
    })
    expect(stray).toEqual([])
  })
})

function sourceFiles(root: string, dir = ''): string[] {
  return readdirSync(root + dir, { withFileTypes: true }).flatMap((entry) => {
    const path = dir ? `${dir}/${entry.name}` : entry.name
    if (entry.isDirectory()) return sourceFiles(root, path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}
