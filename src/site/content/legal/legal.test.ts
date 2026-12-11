import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import type { LegalBlock, LegalLink, LegalPage, LegalSection } from '@/core/content'
import { NOINDEX, pageMetadata, pageSitemapUrls } from '@/core/seo'

import { site } from '../../site.config'
import { footerLinksIn, pageGates } from '../index'
import { footerLinks, legalPages, termsPage } from './index'

const PATHS = ['/terms', '/privacy', '/refund-policy', '/acceptable-use']

function blockLinks(block: LegalBlock): LegalLink[] {
  if (typeof block === 'string') return []
  if (Array.isArray(block)) return block.filter((part): part is LegalLink => typeof part !== 'string')
  if ('list' in block) return block.list.flatMap((item) => blockLinks(item))
  return []
}

function pageLinks(page: LegalPage): LegalLink[] {
  return [...page.intro, ...page.sections.flatMap((s) => s.blocks)].flatMap(blockLinks)
}

describe('legal pages (T19)', () => {
  it('has the four pages, linked from the footer with the accessibility statement, then Contact (T27)', () => {
    expect(legalPages.map((p) => p.path)).toEqual(PATHS)
    expect(footerLinks.map((l) => l.href)).toEqual([...PATHS, '/accessibility', 'mailto:support@shotviva.com'])
    expect(footerLinks.at(-1)?.label).toBe('Contact')
  })

  // Indexable once the site opens (SEO launch handbook PATCH v3 G7, src/site/sitemap-pages.test.ts);
  // the test process has the closed pre-launch switch, so noindex and no sitemap until then.
  it.each(PATHS)('%s is listed for indexing and stays noindex while the switch is closed', (path) => {
    const page = legalPages.find((p) => p.path === path)!
    expect(site.indexing.indexablePaths).toContain(path)
    expect(pageMetadata(site, page).robots).toEqual(NOINDEX)
    expect(pageSitemapUrls(site, pageGates).some((url) => url.endsWith(path))).toBe(false)
  })

  it('uses unique section anchors on every page', () => {
    for (const page of legalPages) {
      const ids = page.sections.map((s) => s.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('links only to pages that exist, files in public/, our own email or https', () => {
    // The MiSans licence ships in public/fonts/misans/ (Third-party notices on the Terms page).
    const known = new Set([...PATHS, '/pricing', '/fonts/misans/LICENSE.pdf'])
    for (const link of legalPages.flatMap(pageLinks)) {
      if (link.href.startsWith('/')) expect(known).toContain(link.href)
      else if (link.href.startsWith('mailto:')) expect(link.href).toBe(`mailto:${site.brand.contactEmail}`)
      else expect(link.href).toMatch(/^https:\/\//)
    }
  })

  // The last numbered section; the Terms then close with the unnumbered Third-party notices
  // (legal.html, T45).
  it('ends every page with the entity contact details from site.config', () => {
    for (const page of legalPages) {
      const sections: readonly LegalSection[] = page.sections
      const contact = sections.filter((section) => !section.plain).at(-1)!
      expect(contact.id).toBe('contact')
      const text = JSON.stringify(contact.blocks)
      expect(text).toContain(site.brand.legalName)
      expect(text).toContain(site.brand.address.street)
      expect(text).toContain(site.brand.contactEmail)
    }
  })

  // Owner 2026-11-05: free-credit display, likeness and IP responsibility must stand out.
  it('gives the free-work, likeness and IP rules their own Terms section, cited by Indemnity', () => {
    const section = (id: string) => JSON.stringify(termsPage.sections.find((s) => s.id === id)?.blocks)
    const responsibility = section('responsibility')
    expect(responsibility).toContain('This photo uses free credits')
    expect(responsibility).toMatch(/parent or legal guardian/)
    expect(responsibility).toMatch(/copyright, trademark or other intellectual property/)
    expect(section('indemnity')).toContain('Free works, likeness and your responsibility')
  })

  // Pages read the entity from config; a literal would go stale when a site swaps site/.
  it('never hard-codes entity facts or Graylum contact details in the text files', () => {
    const dir = join(process.cwd(), 'src', 'site', 'content', 'legal')
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    const { brand } = site
    for (const file of files) {
      const source = readFileSync(join(dir, file), 'utf8')
      for (const literal of [brand.legalName, brand.contactEmail, brand.address.street, 'graylum.com']) {
        expect(source, `${file} contains "${literal}"`).not.toContain(literal)
      }
    }
  })
})

describe('MiSans attribution (ARCHITECTURE §17, DESIGN §6.9)', () => {
  it('sits in the Terms page under Third-party notices and links the licence', () => {
    const notices = termsPage.sections.find((section) => section.id === 'third-party-notices')
    expect(termsPage.sections.at(-1)).toBe(notices)
    expect(notices?.plain).toBe(true)
    expect(notices?.heading).toBe('Third-party notices')
    const text = JSON.stringify(notices?.blocks)
    expect(text).toContain('This site uses the MiSans font, © Xiaomi.')
    expect(notices?.blocks.flatMap(blockLinks).map((link) => link.href)).toContain('/fonts/misans/LICENSE.pdf')
    // The self-hosted Latin fonts, as their OFL files state them.
    expect(text).toContain('Copyright 2024 The Geist Project Authors')
    expect(text).toContain('Copyright 2022 The Instrument Serif Project Authors')
    expect(text).toContain('SIL Open Font License, Version 1.1')
  })
})

describe('footer links', () => {
  // 建站规格 R8: no crawlable link from an indexable page to a sign-in page. Contact used to be
  // /account?help=new, which needs sign-in and is blocked by robots.
  it.each(['en', 'zh'] as const)('the %s footer never links to a sign-in route', (locale) => {
    const links = footerLinksIn(locale)
    for (const { href } of links) expect(href).not.toMatch(/^\/(account|login|signup|app)(\/|\?|$)/)
    const contact = links.at(-1)
    expect(contact?.href).toBe('mailto:support@shotviva.com')
    expect(contact?.label).toBe(locale === 'zh' ? '联系我们' : 'Contact')
  })

  // 建站规格 R8 again, for the page bodies: the refund page names Help & feedback as plain text.
  it('no legal page body links to a sign-in route', () => {
    for (const link of legalPages.flatMap(pageLinks)) expect(link.href).not.toMatch(/^\/(account|login|signup|app)(\/|\?|$)/)
  })
})
