import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

import { savePost } from './commands'

const ID = '11111111-1111-4111-8111-111111111111'

// A client whose blog_posts row holds `before`, and whose save returns a published post.
function client(before: { slug: string; author_name: string } | null) {
  return {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: before, error: null }) }) }) }),
    rpc: async () => ({ data: { id: ID, status: 'published' }, error: null }),
  } as unknown as SupabaseClient
}

const input = (over: Record<string, unknown> = {}) => ({
  id: ID,
  locale: 'en',
  slug: 'how-to',
  title: 'How to',
  description: 'A description long enough to pass.',
  bodyMd: '# Body\n\nText.',
  coverUrl: null,
  coverAlt: null,
  authorName: 'Simon Lee',
  ...over,
})

describe('savePost: addressChanged', () => {
  it('is false for a plain text edit', async () => {
    const out = await savePost(client({ slug: 'how-to', author_name: 'Simon Lee' }), 'admin', input({ title: 'New title' }))
    expect(out.addressChanged).toBe(false)
  })

  it('is true when the slug or the author moves', async () => {
    expect((await savePost(client({ slug: 'old', author_name: 'Simon Lee' }), 'admin', input())).addressChanged).toBe(true)
    expect((await savePost(client({ slug: 'how-to', author_name: 'Someone' }), 'admin', input())).addressChanged).toBe(true)
  })

  it('is false for a new post', async () => {
    expect((await savePost(client(null), 'admin', input({ id: null }))).addressChanged).toBe(false)
  })
})
