import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AppError } from '@/core/errors'

// The display copy route (speed plan E): only after|before and w768.webp, checked before any DB read;
// the 302 is never kept by Vercel; a refused link is the same 404 as the full file's route.
const mocks = vi.hoisted(() => ({ display: vi.fn() }))

vi.mock('@/core/auth', () => ({ createAdminSupabase: () => ({}) }))
vi.mock('@/core/storage', () => ({ r2Store: () => ({}) }))
vi.mock('@/core/work-share', () => ({
  isShareImageSide: (value: string) => value === 'after' || value === 'before',
  SHARE_DISPLAY_FILE: 'w768.webp',
  sharedDisplayUrl: mocks.display,
}))

const { GET } = await import('./route')

const shareId = 'a'.repeat(32)
const jobId = '22222222-2222-4222-8222-222222222222'
const call = (side: string, file: string) =>
  GET(new NextRequest(`https://shotviva.com/api/s/w/${shareId}/${jobId}/${side}/${file}`), { params: Promise.resolve({ shareId, jobId, side, file }) })

beforeEach(() => {
  mocks.display.mockReset().mockResolvedValue('https://r2.example/outputs/x-share.webp?sig=1')
})

describe('GET /api/s/w/<share>/<job>/<side>/<file>', () => {
  it('redirects to the signed copy with private, no-store and noindex', async () => {
    const response = await call('after', 'w768.webp')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('https://r2.example/outputs/x-share.webp?sig=1')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('x-robots-tag')).toBe('noindex')
    expect(mocks.display).toHaveBeenCalledWith(expect.anything(), { shareId, jobId, side: 'after' })
  })

  it('answers 404 for any other side or file name without reading the link', async () => {
    for (const [side, file] of [['original', 'w768.webp'], ['after', 'w1600.webp'], ['after', 'w768.avif'], ['before', '..']]) {
      expect((await call(side!, file!)).status).toBe(404)
    }
    expect(mocks.display).not.toHaveBeenCalled()
  })

  it('answers 404 for a revoked or foreign link, with no location', async () => {
    mocks.display.mockRejectedValue(new AppError('NOT_FOUND', 'Not found'))
    const response = await call('after', 'w768.webp')
    expect(response.status).toBe(404)
    expect(response.headers.get('location')).toBeNull()
  })
})
