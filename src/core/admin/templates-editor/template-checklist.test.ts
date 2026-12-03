import { describe, expect, it } from 'vitest'

import type { ProviderFloors } from '@/core/templates/provider-pricing'

import type { AdminTemplate } from '../templates/types'
import { missingRequired, templateChecklist } from './template-checklist'

// Synthetic numbers only: the real price list is private.
const floors = {
  activeProvider: 'p',
  version: 'v1',
  providers: { p: { medium: { '1k': 10, '2k': 20, '4k': 30 }, high: { '1k': 10, '2k': 20, '4k': 30 } } },
} as unknown as ProviderFloors

const base = {
  id: 't1', name: 'T', description: 'd', visibleIn: ['web'], isActive: false, saleEnabled: false, quality: 'medium',
  creditsCost: { '1k': 12, '2k': 24, '4k': 36 }, unpricedResolutions: [], featuredRank: null, seriesId: null,
  coverBeforeUrl: 'b', coverAfterUrl: 'a', coverLocales: {}, fields: { images: {} },
  prompt: { providerId: 'p', body: 'x', version: 1, styleRefs: [], modelParams: {} },
} as unknown as AdminTemplate

const state = (template: AdminTemplate | null, id: string) => templateChecklist(template, floors).find((item) => item.id === id)!

describe('templateChecklist', () => {
  it('only the save line is open for a template that is not saved yet', () => {
    const items = templateChecklist(null, floors)
    expect(items[0]).toMatchObject({ id: 'saved', state: 'todo', target: { kind: 'save' } })
    expect(items.slice(1).every((item) => item.state === 'todo')).toBe(true)
  })

  it('follows the forced order: sale opened before publish, publish before featured', () => {
    expect(state(base, 'sale')).toMatchObject({ state: 'todo', target: { kind: 'section', section: 'pricing' } })
    expect(state(base, 'active').state).toBe('todo')
    expect(state(base, 'featured')).toMatchObject({ state: 'todo', text: expect.stringContaining('先上架') })
    const live = { ...base, saleEnabled: true, isActive: true }
    expect(state(live, 'sale').state).toBe('done')
    expect(state(live, 'active').state).toBe('done')
    expect(state(live, 'featured').text).toContain('可选')
  })

  it('lists what would refuse a publish even while the sale is closed, without naming the sale twice', () => {
    for (const saleEnabled of [true, false]) {
      const text = state({ ...base, saleEnabled, prompt: null } as AdminTemplate, 'active').text
      expect(text).toContain('缺提示词')
      expect(text).not.toContain('当前目录未开放')
    }
    expect(state({ ...base, saleEnabled: false }, 'active').text).not.toContain('被拒绝')
  })

  it('judges the cover by the same rule as publishing, and not at all for partner-only rows', () => {
    expect(state({ ...base, coverAfterUrl: null }, 'cover').state).toBe('todo')
    expect(state({ ...base, coverBeforeUrl: null, coverAfterUrl: null, coverLocales: { zh: { before: 'b', after: 'a' } } } as AdminTemplate, 'cover').state).toBe('done')
    expect(state({ ...base, visibleIn: ['partner'], coverAfterUrl: null } as AdminTemplate, 'cover').state).toBe('na')
  })

  it('names the tier and the floor when a price is under it, and accepts unpriced tiers', () => {
    const low = state({ ...base, creditsCost: { '1k': 12, '2k': 5, '4k': 36 } }, 'price')
    expect(low.state).toBe('todo')
    expect(low.text).toContain('2K')
    expect(low.text).toContain('20')
    const partial = state({ ...base, unpricedResolutions: ['4k'] } as AdminTemplate, 'price')
    expect(partial.state).toBe('done')
    expect(partial.text).toContain('4K')
    expect(state({ ...base, unpricedResolutions: ['1k', '2k', '4k'] } as AdminTemplate, 'price').state).toBe('todo')
  })

  it('shows unknown, not a guess, when the sale state was not read', () => {
    expect(state({ ...base, saleEnabled: undefined }, 'sale').state).toBe('unknown')
  })

  it('counts the series and the featured line as optional', () => {
    const items = templateChecklist(base, floors)
    expect(items.filter((item) => item.optional).map((item) => item.id)).toEqual(['series', 'featured'])
    expect(missingRequired(items).map((item) => item.id)).toEqual(['sale', 'active'])
  })
})
