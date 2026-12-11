import { describe, expect, it, vi } from 'vitest'

import { formatLegalDate } from '@/core/content/legal/legal-page'
import { pageMetadata } from '@/core/seo'

import { site } from '../site.config'
import { accessibilityPageIn, footerLinksIn } from './index'

vi.mock('@/core/seo/indexing-now', () => ({ indexingOpenNow: () => true }))

const LOCALES = ['en', 'zh'] as const

describe('accessibility statement', () => {
  it.each(LOCALES)('%s names the target and never claims conformance', (locale) => {
    const text = JSON.stringify(accessibilityPageIn(locale))
    expect(text).toContain('2.1')
    expect(text).toContain(site.brand.contactEmail)
    expect(text).not.toMatch(/fully (conforms|compliant)|guarantee|完全符合|完全合规|保证/i)
  })

  it('keeps the two languages in step', () => {
    const shape = (locale: (typeof LOCALES)[number]) => accessibilityPageIn(locale).sections.map((s) => [s.id, s.blocks.length])
    expect(shape('zh')).toEqual(shape('en'))
  })

  it.each(LOCALES)('%s is footer-linked, indexable and paired by hreflang', (locale) => {
    expect(footerLinksIn(locale).map((link) => link.href)).toContain('/accessibility')
    const meta = pageMetadata(site, accessibilityPageIn(locale), locale)
    expect(meta.robots).toEqual({ index: true, follow: true })
    expect(meta.alternates?.languages).toMatchObject({ 'zh-Hans': 'https://shotviva.com/zh/accessibility' })
  })

  it('writes the date in the page language', () => {
    expect(formatLegalDate('2026-12-10')).toBe('10 December 2026')
    expect(formatLegalDate('2026-12-10', 'zh')).toBe('2026年12月10日')
  })
})
