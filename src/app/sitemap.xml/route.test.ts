import { beforeEach, describe, expect, it, vi } from 'vitest'

const { posts, connection } = vi.hoisted(() => ({ posts: vi.fn(), connection: vi.fn(async () => {}) }))
vi.mock('next/server', async (importOriginal) => ({ ...(await importOriginal<object>()), connection }))
vi.mock('@/core/seo/indexing-now', () => ({ indexingOpenNow: () => true, closedSeoFileResponse: async () => null }))
vi.mock('@/core/blog', () => ({ cachedSitemapPosts: posts }))

const { GET } = await import('./route')

const post = { locale: 'en', slug: 'a-post', updatedAt: '2026-11-29T00:00:00Z', authorName: 'Shotviva' }

describe('/sitemap.xml lists sitemap-blog exactly when a post is published', () => {
  beforeEach(() => {
    posts.mockReset()
    connection.mockClear()
  })

  it('leaves it out with no published post', async () => {
    posts.mockResolvedValue([])
    const xml = await (await GET()).text()
    expect(xml).toContain('sitemap-pages.xml')
    expect(xml).not.toContain('sitemap-blog.xml')
  })

  it('lists it once a post is published, and drops it again on take-down, on the next request', async () => {
    posts.mockResolvedValue([post])
    expect(await (await GET()).text()).toContain('sitemap-blog.xml')
    posts.mockResolvedValue([])
    expect(await (await GET()).text()).not.toContain('sitemap-blog.xml')
  })

  // Without this the route is prerendered at build time and a publish never reaches it.
  it('renders per request instead of being prerendered', async () => {
    posts.mockResolvedValue([])
    await GET()
    expect(connection).toHaveBeenCalledTimes(1)
  })
})
