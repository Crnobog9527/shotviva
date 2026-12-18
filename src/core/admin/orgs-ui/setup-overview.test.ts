import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement('a', { href, ...rest }, children as never) }))

const { SetupOverview } = await import('./setup-overview')
const { OrgTypeBadges } = await import('./org-type')

// Fake data only. Owner 2026-12-18: an org whose own affiliate switch is on while the site-wide
// program switch is off must not read as running.
const org = {
  id: '11111111-1111-4111-8111-111111111111', name: 'Acme Studio', refCode: 'SV-K7M2PX', ownerUserId: '22222222-2222-4222-8222-222222222222',
  status: 'suspended' as const, concurrency: null, perWindow: null, batchMax: null, multiTemplateMax: null, batchZip: false, earlyFeatures: false,
  affiliateEnabled: true, affiliateLevels: 2 as const, signupBonusCredits: 0, poolCredits: 0, promoPoolCredits: 0, promoExpiresAt: null,
  adminNote: null, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z',
}
const affiliate = { userId: '22222222-2222-4222-8222-222222222222', slug: 'sv-acme', status: 'active', rates: [] }
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('SetupOverview', () => {
  it('shows the affiliate program as running with its member link while the program is on', () => {
    const html = renderToStaticMarkup(createElement(SetupOverview, { org, affiliate, partner: false, programOn: true }))
    expect(text(html)).toContain('一级和二级')
    expect(html).toContain(`/admin/affiliates?tab=affiliates&amp;id=${affiliate.userId}`)
  })

  it('says the affiliate program does not run and points at the switch while the program is off', () => {
    const html = renderToStaticMarkup(createElement(SetupOverview, { org, affiliate, partner: false, programOn: false }))
    expect(text(html)).toContain('已开，但不生效')
    expect(text(html)).toContain('取消勾选「开启企业联盟营销」')
    expect(text(html)).not.toContain('一级和二级')
    expect(html).not.toContain('tab=affiliates&amp;id=')
    expect(html).toContain('href="/admin/affiliates"')
  })

  it('says 未开 for an org whose own switch is off, whatever the program', () => {
    for (const programOn of [true, false]) {
      const html = renderToStaticMarkup(createElement(SetupOverview, { org: { ...org, affiliateEnabled: false }, affiliate, partner: false, programOn }))
      expect(text(html)).not.toContain('已开，但不生效')
      expect(html).not.toContain('href="/admin/affiliates"')
    }
  })
})

describe('OrgTypeBadges', () => {
  it('greys the 联盟 label while the program is off', () => {
    expect(text(renderToStaticMarkup(createElement(OrgTypeBadges, { setup: 'affiliate' })))).toContain('联盟')
    const off = text(renderToStaticMarkup(createElement(OrgTypeBadges, { setup: 'both', programOn: false })))
    expect(off).toContain('工作台')
    expect(off).toContain('联盟（总开关关着）')
  })
})
