import { beforeEach, describe, expect, it, vi } from 'vitest'

const cacheLife = vi.fn()
vi.mock('next/cache', () => ({ cacheLife, cacheTag: () => undefined }))
vi.mock('../auth/supabase-admin', () => ({ createAdminSupabase: () => ({}) }))

const { logger } = await import('../logger')
const { FAILED_READ_LIFE } = await import('../cache-life')
const { FOOTER_BADGES_LIFE, badgesOrEmpty } = await import('./read')

const row = {
  id: '0f8fad5b-d9cb-469f-a165-70867728950e',
  link_url: 'https://twelve.tools',
  rel: null,
  image_url: 'https://twelve.tools/badge0-white.svg',
  image_width: 200,
  image_height: 54,
  alt_text: 'Featured on Twelve Tools',
}

describe('cached footer badges', () => {
  beforeEach(() => {
    cacheLife.mockClear()
    vi.spyOn(logger, 'error').mockImplementation(() => undefined)
  })

  it('keeps a good read for the normal lifetime', async () => {
    await expect(badgesOrEmpty(async () => [row])).resolves.toEqual([
      { id: row.id, href: row.link_url, rel: null, alt: row.alt_text, image: { src: row.image_url, width: 200, height: 54 } },
    ])
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith(FOOTER_BADGES_LIFE)
  })

  it('shows no badges on a failed read and keeps that for a minute only', async () => {
    const failing = async () => {
      throw new Error('footer_badges read failed')
    }
    await expect(badgesOrEmpty(failing)).resolves.toEqual([])
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith(FAILED_READ_LIFE)
    expect(logger.error).toHaveBeenCalledWith('footer_badges.read_failed', expect.anything())
  })

  it('drops a row that breaks the link rules instead of rendering it', async () => {
    const rows = [
      { ...row, link_url: 'javascript:alert(1)' },
      { ...row, id: '1f8fad5b-d9cb-469f-a165-70867728950e', rel: 'nofollow onclick' },
      { ...row, id: '2f8fad5b-d9cb-469f-a165-70867728950e', image_url: 'http://insecure.example/b.png' },
      { ...row, id: '3f8fad5b-d9cb-469f-a165-70867728950e', image_url: null, image_width: null, image_height: null, rel: 'noopener' },
    ]
    const badges = await badgesOrEmpty(async () => rows)
    expect(badges).toEqual([{ id: rows[3]?.id, href: row.link_url, rel: 'noopener', alt: row.alt_text, image: null }])
  })
})
