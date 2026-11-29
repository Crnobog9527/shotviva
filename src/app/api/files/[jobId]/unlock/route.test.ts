import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AppError } from '@/core/errors'

const mocks = vi.hoisted(() => ({ requireApiUser: vi.fn(), unlockWork: vi.fn(), revalidateTag: vi.fn() }))

vi.mock('@/core/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/auth')>()
  return { assertSameOrigin: actual.assertSameOrigin, requireApiUser: mocks.requireApiUser, createAdminSupabase: () => ({}) }
})
vi.mock('@/core/jobs', () => ({ unlockWork: mocks.unlockWork }))
vi.mock('next/cache', () => ({ revalidateTag: mocks.revalidateTag }))

const { POST } = await import('./route')

const JOB = '11111111-1111-4111-8111-111111111111'
const call = (origin: string | null = 'http://localhost:3000') => {
  const headers = origin ? { origin } : undefined
  return POST(new NextRequest(`http://localhost:3000/api/files/${JOB}/unlock`, { method: 'POST', headers }), { params: Promise.resolve({ jobId: JOB }) })
}

// 解锁原图 (2044): it spends credits, so only this site's own pages may ask, signed in.
describe('POST /api/files/[jobId]/unlock', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireApiUser.mockResolvedValue({ id: 'u1' })
    mocks.unlockWork.mockResolvedValue({ applied: true, unlocked_at: '2026-11-29T00:00:00Z', credits: 90 })
  })

  it('refuses another origin before reading the session or charging anything', async () => {
    expect((await call('https://evil.example')).status).toBe(403)
    expect(mocks.requireApiUser).not.toHaveBeenCalled()
    expect(mocks.unlockWork).not.toHaveBeenCalled()
  })

  it('unlocks the caller’s work, never taking a price from the request, and expires the gallery cache', async () => {
    const response = await call()
    expect(response.status).toBe(200)
    expect(mocks.unlockWork).toHaveBeenCalledWith(expect.anything(), { userId: 'u1', jobId: JOB })
    expect(mocks.revalidateTag).toHaveBeenCalledTimes(1)
  })

  it('answers 402 when the paid credits are short', async () => {
    mocks.unlockWork.mockRejectedValue(new AppError('CREDITS_INSUFFICIENT', 'CREDITS_INSUFFICIENT'))
    expect((await call()).status).toBe(402)
  })
})
