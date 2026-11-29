import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ saved: { id: 'x', status: 'published', locale: 'en', slug: 's', addressChanged: false } as Record<string, unknown>, tags: [] as string[] }))
vi.mock('next/cache', () => ({ refresh: () => {}, updateTag: (tag: string) => state.tags.push(tag) }))
vi.mock('@/core/admin', () => ({ savePost: async () => state.saved, runAdminQuery: (run: () => unknown) => run(), setPostStatus: async () => ({}) }))
vi.mock('@/core/auth', () => ({ createAdminSupabase: () => ({}), requireAdmin: async () => ({ id: 'a' }) }))
vi.mock('@/core/public-env', () => ({ publicEnv: {} }))
vi.mock('@/core/storage', () => ({ r2PublicStore: () => ({}), r2Store: () => ({}) }))
vi.mock('@/app/warm-public-pages', () => ({ warmPublicPagesSoon: () => {} }))

const { savePostAction } = await import('./actions')

describe('savePostAction: which caches a save expires', () => {
  beforeEach(() => {
    state.tags = []
  })

  it('a text edit of a published post leaves the footer-tag reads alone', async () => {
    state.saved = { ...state.saved, status: 'published', addressChanged: false }
    await savePostAction({})
    expect(state.tags).toEqual(['blog'])
  })

  it('a moved slug or author also expires the footer tag the language switch reads', async () => {
    state.saved = { ...state.saved, status: 'published', addressChanged: true }
    await savePostAction({})
    expect(state.tags).toEqual(['blog', 'blog-footer'])
  })

  it('a draft save expires nothing', async () => {
    state.saved = { ...state.saved, status: 'draft', addressChanged: true }
    await savePostAction({})
    expect(state.tags).toEqual([])
  })
})
