import { describe, expect, it, vi } from 'vitest'

import type { LocalizedTemplate } from '@/core/templates'

import type { CatalogueTemplate } from '../catalogue/catalogue-template'
import { loadTemplateChoices } from './template-choices'

vi.mock('@/core/templates', () => ({ cachedWebTemplates: vi.fn(), cachedPosterTemplates: vi.fn(), cachedCatalogueIndex: vi.fn() }))

const rows = [
  { id: 'standalone', photoInput: 'required' },
  { id: 'no-photo', photoInput: 'none' },
  { id: 'slots', photoInput: 'required', imageSlots: [{ key: 'a' }] },
]
const deps = () => ({
  read: vi.fn(async () => rows as unknown as LocalizedTemplate[]),
  posters: vi.fn(async () => [{ id: 'poster', photoInput: 'none' }] as unknown as LocalizedTemplate[]),
  index: vi.fn(async () => null),
  toCard: (row: LocalizedTemplate) => row as unknown as CatalogueTemplate,
})

describe('loadTemplateChoices (需求审核 标记已做出)', () => {
  it('offers every live template, series members, photo-less, slot and poster ones included', async () => {
    const d = deps()
    const { templates, browse } = await loadTemplateChoices('zh', d)
    expect(d.read).toHaveBeenCalledWith('zh', true)
    expect(d.posters).toHaveBeenCalledWith('zh')
    expect(templates.map((t) => t.id)).toEqual(['standalone', 'no-photo', 'slots', 'poster'])
    // No taxonomy: the picker falls back to its flat list.
    expect(browse).toBeNull()
  })
})
