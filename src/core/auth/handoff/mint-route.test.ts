import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AppError } from '../../errors'

// POST /api/auth/handoff: signed-in, same-origin, the caller's own account; admins and accounts
// that cannot hand off get no reference; the database refuses past 20 an hour.
const mocks = vi.hoisted(() => ({ user: null as null | { id: string; role: string; banned: boolean }, rpc: vi.fn() }))

vi.mock('server-only', () => ({}))
vi.mock('../api-guards', () => ({
  assertSameOrigin: (request: NextRequest) => {
    if (request.headers.get('origin') !== 'https://shotviva.com') throw new AppError('FORBIDDEN', 'Bad origin')
  },
  requireApiUser: async () => {
    if (!mocks.user) throw new AppError('UNAUTHORIZED', 'Sign in first')
    return mocks.user
  },
}))
vi.mock('../supabase-admin', () => ({ createAdminSupabase: () => ({ rpc: mocks.rpc }) }))

const { handleHandoffMint } = await import('./mint-route')
const { handoffHash } = await import('./token')

const post = (origin = 'https://shotviva.com') => handleHandoffMint(new NextRequest('https://shotviva.com/api/auth/handoff', { method: 'POST', headers: { origin } }))
const USER = { id: '11111111-1111-4111-8111-111111111111', role: 'user', banned: false }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.user = USER
  mocks.rpc.mockResolvedValue({ data: 'ok', error: null })
})

describe('POST /api/auth/handoff', () => {
  it('mints a reference for the caller and stores only its hash', async () => {
    const response = await post()
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    const { token } = (await response.json()) as { token: string }
    expect(token).toMatch(/^svh_[0-9a-f]{64}$/)
    expect(mocks.rpc).toHaveBeenCalledWith('login_handoff_mint', { p_user_id: USER.id, p_token_hash: handoffHash(token) })
  })

  it('refuses another origin and a visitor without a session', async () => {
    expect((await post('https://evil.test')).status).toBe(403)
    mocks.user = null
    expect((await post()).status).toBe(401)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('gives admins and banned accounts no reference', async () => {
    mocks.user = { ...USER, role: 'admin' }
    expect(await (await post()).json()).toEqual({ token: null })
    mocks.user = { ...USER, banned: true }
    expect(await (await post()).json()).toEqual({ token: null })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('gives an account the database refuses no reference, and says when to come back past the limit', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: 'not_eligible', error: null })
    expect(await (await post()).json()).toEqual({ token: null })
    mocks.rpc.mockResolvedValueOnce({ data: 'rate_limited', error: null })
    const limited = await post()
    expect(limited.status).toBe(429)
    expect(JSON.stringify(await limited.json())).not.toContain('svh_')
  })
})
