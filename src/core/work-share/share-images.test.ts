import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { inputPreviewKeyFor, protectedCopyKeyFor, shareCopyKeyFor, SHARE_COPY_PX } from '@/core/storage'

import { jpeg, png } from '../../../tests/fakes/images'
import { createMemoryStore } from '../../../tests/fakes/memory-store'
import type { RpcClient } from '../billing/rpc'
import { sharedDisplayUrl, sharedImageUrl, warmDisplayCopies } from './share-images'
import { SHARE_IMAGE_CACHE } from './share-image-host'

// The share page's display copies (speed plan E): the same live check as the full file's route,
// so a revoked link, a work outside the link and a before not opted into all stop at once, and a
// free work is only ever cut from its protected copy.

const owner = '11111111-1111-4111-8111-111111111111'
const free = '22222222-2222-4222-8222-222222222222'
const paid = '33333333-3333-4333-8333-333333333333'
const outsider = '44444444-4444-4444-8444-444444444444'
const shareId = 'a'.repeat(32)

const item = (jobId: string, pool: 'free' | 'paid') => ({
  job_id: jobId,
  template_id: 'tpl',
  credit_pool: pool,
  org_id: null,
  unlocked_at: null,
  output_key: `outputs/${owner}/${jobId}.png`,
  aspect_ratio: '4:5',
})

// read_work_share as migration 1871 answers it: the row while the link is live, null once revoked.
function link({ showBefore = false } = {}) {
  const state = { revoked: false, reads: 0 }
  const row = { id: shareId, user_id: owner, title: null, note: null, show_before: showBefore, created_at: '2026-12-10T00:00:00Z', ref: null, items: [item(free, 'free'), item(paid, 'paid')] }
  const db: RpcClient = {
    rpc: async (fn, args) => {
      state.reads += 1
      expect([fn, args]).toEqual(['read_work_share', { p_share_id: shareId }])
      return { data: state.revoked ? null : row, error: null }
    },
  }
  return { db, state }
}

async function storeWithWorks() {
  const r2 = createMemoryStore()
  for (const job of [free, paid, outsider]) r2.upload(`outputs/${owner}/${job}.png`, await png(1600, 2000), 'image/png')
  r2.upload(inputPreviewKeyFor(owner, paid), await jpeg(614, 768), 'image/webp')
  return r2.store
}

const keyOf = (url: string) => url.replace(/^memory:\/\/get\//, '').replace(/\?.*$/, '')
const queryOf = (url: string) => new URL(url.replace(/^memory:/, 'http:')).searchParams

describe('a share page display copy', () => {
  it('is a 768 px WebP of the clean file for a paid work, short-cached and signed for 5 minutes', async () => {
    const { db } = link()
    const store = await storeWithWorks()
    const url = await sharedDisplayUrl({ db, store }, { shareId, jobId: paid, side: 'after' })
    expect(keyOf(url)).toBe(shareCopyKeyFor(owner, paid, null))
    expect(queryOf(url).get('expires')).toBe('300')
    expect(queryOf(url).get('cache')).toBe(SHARE_IMAGE_CACHE)
    const meta = await sharp(await store.get(keyOf(url))).metadata()
    expect([meta.format, Math.max(meta.width ?? 0, meta.height ?? 0)]).toEqual(['webp', SHARE_COPY_PX])
  })

  it('is cut from the protected copy for a free work, never from its clean original', async () => {
    const { db } = link()
    const store = await storeWithWorks()
    const url = await sharedDisplayUrl({ db, store }, { shareId, jobId: free, side: 'after' })
    expect(keyOf(url)).toBe(shareCopyKeyFor(owner, free, 'corner'))
    expect(await store.head(protectedCopyKeyFor(owner, free, 'corner'))).not.toBeNull()
    expect(await store.head(shareCopyKeyFor(owner, free, null))).toBeNull()
  })

  it('stops the moment the link is revoked, even for a copy that already exists', async () => {
    const { db, state } = link()
    const store = await storeWithWorks()
    await sharedDisplayUrl({ db, store }, { shareId, jobId: paid, side: 'after' })
    state.revoked = true
    for (const jobId of [paid, free]) await expect(sharedDisplayUrl({ db, store }, { shareId, jobId, side: 'after' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(sharedImageUrl({ db, store }, { shareId, jobId: paid, side: 'after' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('never serves a work outside the link, nor a before the sharer did not opt into', async () => {
    const closed = link()
    const store = await storeWithWorks()
    await expect(sharedDisplayUrl({ db: closed.db, store }, { shareId, jobId: outsider, side: 'after' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(sharedDisplayUrl({ db: closed.db, store }, { shareId, jobId: paid, side: 'before' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await store.head(shareCopyKeyFor(owner, outsider, null))).toBeNull()
    const open = link({ showBefore: true })
    expect(keyOf(await sharedDisplayUrl({ db: open.db, store }, { shareId, jobId: paid, side: 'before' }))).toBe(inputPreviewKeyFor(owner, paid))
    await expect(sharedDisplayUrl({ db: open.db, store }, { shareId, jobId: free, side: 'before' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('reads the link on every request: nothing about it is remembered between calls', async () => {
    const { db, state } = link()
    const store = await storeWithWorks()
    await sharedDisplayUrl({ db, store }, { shareId, jobId: paid, side: 'after' })
    await sharedDisplayUrl({ db, store }, { shareId, jobId: paid, side: 'after' })
    expect(state.reads).toBe(2)
  })

  it('is made for the first works right after the link is, and a failure there throws nothing', async () => {
    const { db, state } = link()
    const store = await storeWithWorks()
    await warmDisplayCopies({ db, store }, shareId)
    expect(await store.head(shareCopyKeyFor(owner, free, 'corner'))).not.toBeNull()
    expect(await store.head(shareCopyKeyFor(owner, paid, null))).not.toBeNull()
    state.revoked = true
    await expect(warmDisplayCopies({ db, store: createMemoryStore().store }, shareId)).resolves.toBeUndefined()
  })
})
