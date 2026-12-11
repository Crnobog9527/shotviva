import { describe, expect, it } from 'vitest'

import { badgeInputSchema } from '@/core/footer-badges'

import { emptyForm, toForm, toSaveInput } from './form-state'

const row = {
  id: '0f8fad5b-d9cb-469f-a165-70867728950e',
  name: 'Postmake',
  link_url: 'https://postmake.io/submit',
  rel: 'noopener',
  image_url: 'https://postmake.io/postmake_badge_light.png',
  image_width: 240,
  image_height: 76,
  alt_text: 'Featured on the Postmake directory',
  sort_order: 50,
  is_enabled: true,
  updated_at: '2026-12-11T10:00:00Z',
}

describe('footer badge form', () => {
  it('round-trips a row into a valid save', () => {
    const input = toSaveInput(toForm(row), row.id)
    expect(badgeInputSchema.parse(input)).toMatchObject({ id: row.id, imageWidth: 240, imageHeight: 76, rel: 'noopener', sortOrder: 50 })
  })

  it('places a new badge after the last one', () => {
    expect(emptyForm([row]).sortOrder).toBe('60')
    expect(emptyForm([]).sortOrder).toBe('10')
  })

  it('sends empty sizes as none, so a text link saves', () => {
    const form = { ...toForm(row), imageUrl: '', imageWidth: '', imageHeight: '' }
    expect(badgeInputSchema.safeParse(toSaveInput(form)).success).toBe(true)
  })
})
