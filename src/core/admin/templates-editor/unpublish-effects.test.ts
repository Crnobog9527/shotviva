import { describe, expect, it } from 'vitest'

import type { AdminTemplate } from '../templates/types'
import { unpublishEffects } from './unpublish-effects'

const row = (id: string, extra: Partial<AdminTemplate> = {}) =>
  ({ id, isActive: true, seriesId: null, featuredRank: null, ...extra }) as AdminTemplate
const series = [{ id: 's1', nameZh: '系列一', nameEn: 'Series One' }, { id: 's2', nameZh: '系列二' }]

describe('unpublishEffects', () => {
  it('has no effects for a standalone template off the home list', () => {
    expect(unpublishEffects(row('a'), [row('a')], series)).toEqual({ series: null, featured: null })
  })

  it('names the series in both languages and counts who stays in it', () => {
    const all = [row('a', { seriesId: 's1' }), row('b', { seriesId: 's1' }), row('c', { seriesId: 's1', isActive: false })]
    expect(unpublishEffects(all[0]!, all, series).series).toEqual({ nameZh: '系列一', nameEn: 'Series One', remaining: 1 })
  })

  it('shows the English site falling back to the Chinese name', () => {
    const all = [row('a', { seriesId: 's2' })]
    expect(unpublishEffects(all[0]!, all, series).series).toMatchObject({ nameZh: '系列二', nameEn: '系列二' })
  })

  it('gives the place in the home featured list, in display order', () => {
    const all = [row('a', { featuredRank: 2 }), row('b', { featuredRank: 1 }), row('c', { featuredRank: 3 })]
    expect(unpublishEffects(all[0]!, all, series).featured).toEqual({ position: 2, total: 3 })
  })
})
