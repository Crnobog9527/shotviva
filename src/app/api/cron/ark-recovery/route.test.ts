import { beforeEach, expect, it, vi } from 'vitest'

const { rpc, env } = vi.hoisted(() => ({ rpc: vi.fn(), env: { value: {} as Record<string, unknown> } }))
vi.mock('server-only', () => ({}))
vi.mock('@/core/auth/supabase-admin', () => ({ createAdminSupabase: () => ({ rpc }) }))
vi.mock('@/core/env', () => ({ serverEnv: () => env.value }))
vi.mock('@/core/storage/r2-store', () => ({ r2Store: () => ({}) }))
vi.mock('@/modules/image', () => ({ arkLookUp: () => async () => ({ usages: [], image: null, refused: false }) }))

const { GET } = await import('./route')

const req = (value: string) => new Request('https://site.test/api/cron/ark-recovery', { headers: { authorization: value } })
const configured = { CRON_SECRET: 'local-cron-fixture', CNY_PER_USD: 7.2, VOLC_TLS_ACCESS_KEY_ID: 'AK', VOLC_TLS_SECRET_ACCESS_KEY: 'SK', ARK_TLS_TOPIC_ID: 'topic' }
beforeEach(() => { vi.clearAllMocks(); env.value = configured })

it('refuses missing and incorrect credentials without touching a job', async () => {
  for (const token of ['', 'Bearer wrong']) expect((await GET(req(token))).status).toBe(401)
  expect(rpc).not.toHaveBeenCalled()
})

it('does nothing without its TLS settings', async () => {
  env.value = { CRON_SECRET: 'local-cron-fixture' }
  const response = await GET(req('Bearer local-cron-fixture'))
  expect(await response.json()).toEqual({ skipped: 'not_configured' })
  expect(rpc).not.toHaveBeenCalled()
})

it('claims at most one batch a run and reports the tally', async () => {
  rpc.mockResolvedValueOnce({ data: [], error: null })
  const response = await GET(req('Bearer local-cron-fixture'))
  expect(rpc).toHaveBeenCalledWith('claim_held_generation_jobs', { p_limit: 5, p_lease: '70 seconds' })
  expect(await response.json()).toEqual({ recovered: 0, refunded: 0, left: 0, settled_elsewhere: 0, lookup_failed: 0 })
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
  expect((await GET(req('Bearer local-cron-fixture'))).status).toBe(500)
})
