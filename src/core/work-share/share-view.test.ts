import { describe, expect, it } from 'vitest'

import { createShareSchema, isWorkShareId, sharedRowSchema, type WorkShare } from './share-schema'
import { shareViewOf } from './share-view'

const owner = '11111111-1111-4111-8111-111111111111'
const org = '44444444-4444-4444-8444-444444444444'
const share: WorkShare = {
  id: 'a'.repeat(32),
  ownerId: owner,
  title: 'Menu',
  note: null,
  showBefore: true,
  createdAt: new Date('2026-11-22T00:00:00Z'),
  ref: 'chef-ann',
  items: [
    { jobId: '22222222-2222-4222-8222-222222222222', templateId: 'tpl', creditPool: 'free', unlockedAt: null, orgId: null, outputKey: `outputs/${owner}/x.png`, aspectRatio: '4:5' },
    { jobId: '33333333-3333-4333-8333-333333333333', templateId: 'gone', creditPool: 'paid', unlockedAt: null, orgId: null, outputKey: `outputs/${owner}/y.png`, aspectRatio: null },
    { jobId: '55555555-5555-4555-8555-555555555555', templateId: 'tpl', creditPool: 'free', unlockedAt: null, orgId: org, outputKey: `outputs/${owner}/z.png`, aspectRatio: '1:1' },
  ],
}

describe('the public view of a link', () => {
  it('carries only route paths: no storage key and no owner id', () => {
    const view = shareViewOf(share, new Set([share.items[0]!.jobId]), (id) => (id === 'tpl' ? 'Plated dish' : 'Photo'))
    const text = JSON.stringify(view)
    expect(text).not.toContain('outputs/')
    expect(text).not.toContain(owner)
    expect(text).not.toContain(org)
    expect(view.works.map((work) => [work.afterUrl, work.beforeUrl, work.mark, work.templateName])).toEqual([
      [`/api/s/w/${share.id}/${share.items[0]!.jobId}/after`, `/api/s/w/${share.id}/${share.items[0]!.jobId}/before`, 'corner', 'Plated dish'],
      [`/api/s/w/${share.id}/${share.items[1]!.jobId}/after`, null, null, 'Photo'],
      [`/api/s/w/${share.id}/${share.items[2]!.jobId}/after`, null, 'sample', 'Plated dish'],
    ])
  })

  it('shows the image CDN display copies when that is on, and keeps the full routes for the link preview', () => {
    const cdn = 'https://img-eo.shotviva.com'
    const [first, second] = shareViewOf(share, new Set([share.items[0]!.jobId]), () => 'Photo', cdn).works
    const job = share.items[0]!.jobId
    expect([first?.afterSrc, first?.beforeSrc]).toEqual([`${cdn}/api/s/w/${share.id}/${job}/after/w768.webp`, `${cdn}/api/s/w/${share.id}/${job}/before/w768.webp`])
    expect([first?.afterUrl, first?.beforeUrl]).toEqual([`/api/s/w/${share.id}/${job}/after`, `/api/s/w/${share.id}/${job}/before`])
    expect(second?.beforeSrc).toBeNull()
    const off = shareViewOf(share, new Set([job]), () => 'Photo').works[0]
    expect([off?.afterSrc, off?.beforeSrc]).toEqual([off?.afterUrl, off?.beforeUrl])
  })

  it('has no before at all when the sharer did not opt in', () => {
    const view = shareViewOf({ ...share, showBefore: false }, new Set(), () => 'Photo')
    expect(view.works.every((work) => work.beforeUrl === null && work.beforeSrc === null)).toBe(true)
  })
})

describe('share requests', () => {
  const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
  it('take 1 to 30 distinct works, off by default for originals', () => {
    expect(createShareSchema.parse({ jobIds: [id(1)] })).toMatchObject({ showBefore: false })
    expect(createShareSchema.safeParse({ jobIds: [] }).success).toBe(false)
    expect(createShareSchema.safeParse({ jobIds: [id(1), id(1)] }).success).toBe(false)
    expect(createShareSchema.safeParse({ jobIds: Array.from({ length: 31 }, (_, n) => id(n)) }).success).toBe(false)
    expect(createShareSchema.safeParse({ jobIds: [id(1)], title: 'x'.repeat(81) }).success).toBe(false)
    expect(createShareSchema.parse({ jobIds: [id(1)], title: '  Menu  ' }).title).toBe('Menu')
  })

  it('recognise only a 32-hex link id', () => {
    expect(isWorkShareId('a'.repeat(32))).toBe(true)
    expect(isWorkShareId('A'.repeat(32))).toBe(false)
    expect(isWorkShareId('../etc')).toBe(false)
  })
})

describe('a share row without org_id (read_work_share before 2043)', () => {
  it('does not parse, so the link reads as missing instead of guessing a free work’s mark', () => {
    const item = { job_id: '22222222-2222-4222-8222-222222222222', template_id: 'tpl', credit_pool: 'free', output_key: 'outputs/x.png', aspect_ratio: null }
    const row = { id: 'a'.repeat(32), user_id: owner, title: null, note: null, show_before: false, created_at: '2026-11-29T00:00:00Z', ref: null }
    expect(sharedRowSchema.safeParse({ ...row, items: [item] }).success).toBe(false)
    expect(sharedRowSchema.safeParse({ ...row, items: [{ ...item, org_id: null }] }).success).toBe(true)
  })
})
