import { beforeEach, describe, expect, it, vi } from 'vitest'

import { benefits } from '../../../../tests/t94-config'

// The other browser's half of the WeChat sign-in hand-off: the reference names an account, only an
// SMS code to that account's own number signs in, the reference is spent by the first good code and
// only for the account it names, and the way back is the pricing page without the reference.
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  signOut: vi.fn(),
  onVerifiedSignIn: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`)
  }),
}))

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.7' }),
  cookies: async () => new Map(),
}))
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('../../i18n/server', () => ({ currentLocale: async () => 'zh' }))
vi.mock('../supabase-server', () => ({
  createSessionSupabase: async () => ({ auth: { signInWithOtp: mocks.signInWithOtp, verifyOtp: mocks.verifyOtp, signOut: mocks.signOut } }),
}))
vi.mock('../supabase-admin', () => ({ createAdminSupabase: () => ({ rpc: mocks.rpc }) }))
vi.mock('../first-sign-in', () => ({ onVerifiedSignIn: mocks.onVerifiedSignIn }))

const { readHandoff, sendHandoffCode, verifyHandoffCode } = await import('./flow')
const { handoffHash } = await import('./token')

const TOKEN = `svh_${'5a'.repeat(32)}`
const OWNER = '11111111-1111-4111-8111-111111111111'
const PHONE = '8614000000001'
const NEXT = '/zh/pricing?buy=pro_monthly&ref=cafe-one'

// The database's answers by function; `live` turns the reference off (expired, spent, unknown).
const db = { live: true, consented: true, spent: false }
function answer(fn: string, args: Record<string, unknown>) {
  if (fn === 'login_handoff_peek') {
    return db.live && args.p_token_hash === handoffHash(TOKEN) ? [{ user_id: OWNER, phone: PHONE, consented: db.consented }] : []
  }
  if (fn === 'login_handoff_consume') {
    const ok = db.live && !db.spent && args.p_user_id === OWNER
    if (ok) db.spent = true
    return ok
  }
  return 'ok'
}

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}
const signedIn = (id: string) => mocks.verifyOtp.mockResolvedValue({ data: { user: { id, user_metadata: {} } }, error: null })
const rpcCalls = (fn: string) => mocks.rpc.mock.calls.filter(([name]) => name === fn)

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(db, { live: true, consented: true, spent: false })
  mocks.rpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => ({ data: answer(fn, args), error: null }))
  mocks.signInWithOtp.mockResolvedValue({ data: {}, error: null })
  mocks.signOut.mockResolvedValue({ error: null })
  signedIn(OWNER)
})

describe('readHandoff', () => {
  it('shows the account number masked, never the number, the account or the reference', async () => {
    const view = await readHandoff(TOKEN)
    expect(view).toEqual({ status: 'ok', phone: '140****0001', consented: true })
    expect(JSON.stringify(view)).not.toMatch(/14000000001|1111|svh_/)
    // The database only ever sees the hash.
    expect(JSON.stringify(mocks.rpc.mock.calls)).not.toContain(TOKEN)
  })

  it('is expired for an unknown, spent or malformed reference', async () => {
    db.live = false
    expect(await readHandoff(TOKEN)).toEqual({ status: 'expired' })
    mocks.rpc.mockClear()
    expect(await readHandoff('svh_123')).toEqual({ status: 'expired' })
    expect(await readHandoff(undefined)).toEqual({ status: 'expired' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})

describe('sendHandoffCode', () => {
  it('texts the account its own number through the usual limits, and never creates an account', async () => {
    expect(await sendHandoffCode(form({ token: TOKEN, captchaToken: 'cap' }))).toEqual({ status: 'sent' })
    expect(rpcCalls('sms_request_send')).toHaveLength(1)
    expect(mocks.signInWithOtp).toHaveBeenCalledWith({
      phone: '+8614000000001',
      options: expect.objectContaining({ channel: 'sms', shouldCreateUser: false, captchaToken: 'cap' }),
    })
  })

  it('asks for the box only from an account with no recorded consent', async () => {
    db.consented = false
    expect(await sendHandoffCode(form({ token: TOKEN }))).toEqual({ status: 'error', code: 'AUTH_CONSENT_REQUIRED' })
    expect(mocks.signInWithOtp).not.toHaveBeenCalled()
    expect(await sendHandoffCode(form({ token: TOKEN, consent: 'on' }))).toEqual({ status: 'sent' })
  })

  it('sends nothing for a reference that no longer works', async () => {
    db.live = false
    expect(await sendHandoffCode(form({ token: TOKEN }))).toEqual({ status: 'error', code: 'AUTH_HANDOFF_EXPIRED' })
    expect(await sendHandoffCode(form({ token: 'nope' }))).toEqual({ status: 'error', code: 'AUTH_HANDOFF_EXPIRED' })
    expect(rpcCalls('sms_request_send')).toHaveLength(0)
    expect(mocks.signInWithOtp).not.toHaveBeenCalled()
  })

  it('passes our own limits on as before', async () => {
    mocks.rpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => ({ data: fn === 'sms_request_send' ? 'phone_cooldown' : answer(fn, args), error: null }))
    expect(await sendHandoffCode(form({ token: TOKEN }))).toEqual({ status: 'error', code: 'AUTH_SMS_COOLDOWN' })
    expect(mocks.signInWithOtp).not.toHaveBeenCalled()
  })
})

describe('verifyHandoffCode', () => {
  const verify = (fields: Record<string, string> = {}) => verifyHandoffCode(form({ token: TOKEN, code: '123456', next: NEXT, ...fields }), benefits)

  it('signs in, spends the reference and goes back to the same plan, language and partner without it', async () => {
    await expect(verify()).rejects.toThrow(`redirect:${NEXT}`)
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ phone: '+8614000000001', token: '123456', type: 'sms' })
    expect(rpcCalls('login_handoff_consume')[0]![1]).toEqual({ p_token_hash: handoffHash(TOKEN), p_user_id: OWNER })
    expect(mocks.onVerifiedSignIn).toHaveBeenCalledWith(OWNER, benefits, 'phone', 'zh', null)
    expect(mocks.redirect.mock.calls[0]![0]).not.toContain('svh_')
  })

  it('works once: a second use of the same link is refused and signed out again', async () => {
    await expect(verify()).rejects.toThrow('redirect:')
    mocks.signOut.mockClear()
    // A fresh code for the same number would still sign in at Supabase: the spent reference stops it.
    expect(await verify()).toEqual({ status: 'error', code: 'AUTH_HANDOFF_EXPIRED' })
  })

  it('keeps the link usable after a wrong code', async () => {
    mocks.verifyOtp.mockResolvedValueOnce({ data: { user: null }, error: { code: 'otp_expired', status: 403 } })
    expect(await verify()).toEqual({ status: 'error', code: 'AUTH_OTP_INVALID' })
    expect(rpcCalls('login_handoff_consume')).toHaveLength(0)
    await expect(verify()).rejects.toThrow('redirect:')
  })

  it('signs out again when the code signed in another account (the number moved)', async () => {
    signedIn('22222222-2222-4222-8222-222222222222')
    expect(await verify()).toEqual({ status: 'error', code: 'AUTH_HANDOFF_EXPIRED' })
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(mocks.onVerifiedSignIn).not.toHaveBeenCalled()
    expect(mocks.redirect).not.toHaveBeenCalled()
  })

  it('fails gracefully after expiry, without asking Supabase', async () => {
    db.live = false
    expect(await verify()).toEqual({ status: 'error', code: 'AUTH_HANDOFF_EXPIRED' })
    expect(mocks.verifyOtp).not.toHaveBeenCalled()
  })

  it('only ever goes back to the pricing page', async () => {
    await expect(verify({ next: '/zh/account/billing' })).rejects.toThrow('redirect:/zh/pricing')
    db.spent = false
    await expect(verify({ next: 'https://evil.test/pricing' })).rejects.toThrow('redirect:/zh/pricing')
  })
})
