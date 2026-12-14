import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { FooterBadges } from './footer-badges'

const twelve = {
  id: 'a',
  href: 'https://twelve.tools',
  rel: null,
  alt: 'Featured on Twelve Tools',
  image: { src: 'https://twelve.tools/badge0-white.svg', width: 200, height: 54 },
}
const neeed = { id: 'b', href: 'https://neeed.directory/products/shotviva?utm_source=shotviva', rel: 'noopener', alt: 'Featured on neeed.directory', image: null }

describe('footer badges', () => {
  it('renders each badge as a plain server-side link the directory can find', () => {
    const html = renderToStaticMarkup(createElement(FooterBadges, { label: 'Featured on', badges: [twelve, neeed] }))
    expect(html).toContain('<a href="https://twelve.tools" target="_blank" rel="noopener"><img')
    expect(html).toContain('width="200" height="54" loading="lazy"')
    expect(html).toContain('href="https://neeed.directory/products/shotviva?utm_source=shotviva" target="_blank" rel="noopener">Featured on neeed.directory</a>')
    expect(html).not.toContain('nofollow')
  })

  it.each([
    ['', 'noopener'],
    ['   ', 'noopener'],
    ['external', 'external noopener'],
    ['external NOOPENER', 'external NOOPENER'],
  ])('preserves existing rel tokens for %j', (rel, expected) => {
    const html = renderToStaticMarkup(createElement(FooterBadges, { label: 'Featured on', badges: [{ ...twelve, rel }] }))
    expect(html).toContain('rel="' + expected + '"')
  })

  it('renders nothing without badges', () => {
    expect(renderToStaticMarkup(createElement(FooterBadges, { label: 'Featured on', badges: [] }))).toBe('')
  })
})
