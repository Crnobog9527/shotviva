import { notFound } from 'next/navigation'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const spies = vi.hoisted(() => ({ admin: vi.fn(), db: vi.fn(), search: vi.fn() }))
vi.mock('@/core/auth', () => ({ createAdminSupabase: spies.db, requireAdmin: spies.admin }))
vi.mock('./search', () => ({ searchAdmin: spies.search }))

const { adminSearchAction } = await import('./actions')

describe('adminSearchAction', () => {
  beforeEach(() => vi.resetAllMocks())

  it('404s a non-admin before reading anything', async () => {
    spies.admin.mockImplementation(notFound)
    await expect(adminSearchAction('a@b.test')).rejects.toMatchObject({ digest: expect.stringMatching(/404/) })
    expect(spies.db).not.toHaveBeenCalled()
    expect(spies.search).not.toHaveBeenCalled()
  })

  it('reads nothing for a short, overlong or non-text query', async () => {
    spies.admin.mockResolvedValue({ id: 'admin' })
    for (const query of ['a', ' ', 'x'.repeat(300), 42, null]) await expect(adminSearchAction(query)).resolves.toEqual([])
    expect(spies.search).not.toHaveBeenCalled()
  })

  it('searches the trimmed query for an admin', async () => {
    spies.admin.mockResolvedValue({ id: 'admin' })
    spies.db.mockReturnValue('db')
    spies.search.mockResolvedValue([])
    await adminSearchAction('  cook@ ')
    expect(spies.search).toHaveBeenCalledWith('db', 'cook@')
  })
})
