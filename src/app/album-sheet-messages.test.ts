import { expect, it } from 'vitest'

import en from '@/site/messages/en.json'
import zh from '@/site/messages/zh.json'

// The long-press save sheet (works page, phones that cannot share files): a short title that says
// what to do, the count on its own line, in both languages.
it('the album sheet has a title, a hint and a count line in zh and en', () => {
  for (const messages of [zh, en]) {
    const bulk = messages.app.workShare.bulk
    expect(bulk.albumTitle.length).toBeGreaterThan(0)
    expect(bulk.albumTitle).not.toContain('{count')
    expect(bulk.albumHint.length).toBeGreaterThan(0)
    expect(bulk.albumTotal).toContain('{count')
  }
  expect(zh.app.workShare.bulk.albumTitle).toBe('长按图片保存到相册')
})
