import { notFound } from 'next/navigation'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const spies = vi.hoisted(() => ({ admin: vi.fn(), db: vi.fn() }))
vi.mock('@/core/auth', () => ({ createAdminSupabase: spies.db, requireAdmin: spies.admin }))

const { default: page } = await import('./page')

describe('/admin/audit', () => {
  beforeEach(() => vi.resetAllMocks())

  it('404s a non-admin before reading anything', async () => {
    spies.admin.mockImplementation(notFound)
    await expect(page({ searchParams: Promise.resolve({ q: 'a@b.test' }), params: Promise.resolve({ locale: 'zh' }) } as never)).rejects.toMatchObject({ digest: expect.stringMatching(/404/) })
    expect(spies.db).not.toHaveBeenCalled()
  })
})
