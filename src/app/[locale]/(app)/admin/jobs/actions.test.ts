import { beforeEach, describe, expect, it, vi } from 'vitest'

// Server actions are public endpoints: every jobs action checks the admin role before it touches
// the database, pays as the signed-in admin (never an id from the browser) and scopes a user's
// history to the user id it was asked for.

const state = vi.hoisted(() => ({ admin: true, compensate: vi.fn(), compensateMany: vi.fn(), list: vi.fn() }))
vi.mock('next/cache', () => ({ refresh: () => {} }))
vi.mock('@/core/auth', () => ({
  createAdminSupabase: () => ({ db: true }),
  requireAdmin: async () => {
    if (!state.admin) throw new Error('NEXT_HTTP_ERROR_FALLBACK;404')
    return { id: 'admin-1' }
  },
}))
vi.mock('@/core/storage', () => ({ r2Store: () => ({}) }))
vi.mock('@/core/poster/stale-photos', () => ({ refundStalePhotos: vi.fn() }))
vi.mock('@/core/admin', async () => {
  const { jobFiltersSchema } = await import('@/core/admin/jobs/filters')
  return {
    compensateJob: state.compensate,
    compensateJobs: state.compensateMany,
    listJobs: state.list,
    jobFiltersSchema,
    refundStuckJobs: vi.fn(),
    viewWork: vi.fn(),
    runAdminQuery: async (run: () => Promise<unknown>) => ({ ok: true, value: await run() }),
  }
})

const { compensateJobAction, compensateJobsAction, listUserJobsAction } = await import('./actions')

const USER = '0b0a4d1e-8c3f-4a51-9d0e-0b6f3b1c2a11'

describe('jobs actions', () => {
  beforeEach(() => {
    state.admin = true
    state.compensate.mockReset().mockResolvedValue({ applied: true, credits: 90, pool: 'paid' })
    state.list.mockReset().mockResolvedValue({ items: [], nextCursor: null })
  })

  it('refuses a non-admin before reading or paying anything', async () => {
    state.admin = false
    await expect(compensateJobAction({ jobId: USER })).rejects.toThrow('404')
    await expect(listUserJobsAction({ userId: USER })).rejects.toThrow('404')
    await expect(compensateJobsAction({ jobIds: [USER] })).rejects.toThrow('404')
    expect(state.compensate).not.toHaveBeenCalled()
    expect(state.compensateMany).not.toHaveBeenCalled()
    expect(state.list).not.toHaveBeenCalled()
  })

  it('compensates as the signed-in admin', async () => {
    expect(await compensateJobAction({ jobId: USER })).toEqual({ ok: true, value: { applied: true } })
    expect(state.compensate).toHaveBeenCalledWith({ db: true }, 'admin-1', USER)
  })

  it('batch-compensates as the signed-in admin', async () => {
    state.compensateMany.mockResolvedValue([{ jobId: USER, outcome: 'applied', credits: 90 }])
    expect(await compensateJobsAction({ jobIds: [USER] })).toEqual({ ok: true, value: [{ jobId: USER, outcome: 'applied', credits: 90 }] })
    expect(state.compensateMany).toHaveBeenCalledWith({ db: true }, 'admin-1', [USER])
  })

  it('reads one user history with the browser filters, never another user or a reference', async () => {
    await listUserJobsAction({ userId: USER, filters: { user: 'someone-else', ref: 'abcdef12', status: 'failed', comp: 'yes' } })
    expect(state.list).toHaveBeenCalledWith({ db: true }, { user: USER, ref: undefined, status: 'failed', comp: 'yes' })
  })
})
