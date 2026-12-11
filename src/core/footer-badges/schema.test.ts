import { describe, expect, it } from 'vitest'

import { badgeInputSchema, isBadgeRel, isBadgeUrl } from './schema'

const valid = {
  name: 'neeed.directory',
  linkUrl: 'https://neeed.directory/products/shotviva?utm_source=shotviva',
  rel: ' noopener ',
  imageUrl: 'https://neeed.directory/badges/neeed-badge-light.svg',
  imageWidth: 139,
  imageHeight: 44,
  altText: 'Featured on neeed.directory',
  sortOrder: 40,
  isEnabled: true,
}

const reason = (input: unknown) => badgeInputSchema.safeParse(input).error?.issues[0]?.message

describe('footer badge rules', () => {
  it('accepts a directory badge and tidies rel', () => {
    expect(badgeInputSchema.parse(valid)).toMatchObject({ rel: 'noopener', imageWidth: 139 })
    expect(badgeInputSchema.parse({ ...valid, rel: '' }).rel).toBeNull()
  })

  it('takes a text link: no image and no size', () => {
    expect(badgeInputSchema.parse({ ...valid, imageUrl: '', imageWidth: null, imageHeight: null }).imageUrl).toBeNull()
  })

  it('refuses links that are not plain https', () => {
    for (const url of ['http://twelve.tools', 'javascript:alert(1)', '//evil.example', 'https://a\\@b.example', 'https://user@evil.example', '/pricing']) {
      expect(isBadgeUrl(url), url).toBe(false)
    }
    expect(reason({ ...valid, linkUrl: 'http://twelve.tools' })).toBe('url')
    expect(reason({ ...valid, imageUrl: 'data:image/svg+xml,<svg/>' })).toBe('url')
  })

  it('only takes known rel words', () => {
    expect(isBadgeRel('noopener noreferrer')).toBe(true)
    expect(isBadgeRel('noopener" onmouseover="x')).toBe(false)
    expect(reason({ ...valid, rel: 'dofollow' })).toBe('rel')
  })

  it('needs both sides of the size exactly when there is an image', () => {
    expect(reason({ ...valid, imageHeight: null })).toBe('size')
    expect(reason({ ...valid, imageUrl: '' })).toBe('size')
    expect(reason({ ...valid, imageUrl: '', imageWidth: null, imageHeight: 44 })).toBe('size')
  })
})
