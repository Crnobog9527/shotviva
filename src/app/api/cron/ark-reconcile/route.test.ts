import { beforeEach, expect, it, vi } from 'vitest'

const { from, env, usage, notify } = vi.hoisted(() => ({
  from: vi.fn(), env: { value: {} as Record<string, unknown> }, usage: vi.fn(), notify: vi.fn(async () => {}),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/core/auth/supabase-admin', () => ({ createAdminSupabase: () => ({ from }) }))
vi.mock('@/core/env', () => ({ serverEnv: () => env.value }))
vi.mock('@/core/alerts', () => ({ notifyOwnerNow: notify }))
vi.mock('@/core/volc/ark-usage', () => ({ arkHourlyOutputTokens: usage }))
vi.mock('@/modules/image', () => ({ arkImageTokens: () => 4096 }))

const { GET } = await import('./route')

const req = (value: string) => new Request('https://site.test/api/cron/ark-reconcile', { headers: { authorization: value } })
const configured = { CRON_SECRET: 'local-cron-fixture', VOLC_ARK_USAGE_ACCESS_KEY_ID: 'AK', VOLC_ARK_USAGE_SECRET_ACCESS_KEY: 'SK', ARK_RECONCILE_APIKEY_ID: 'key-id' }

function table(data: unknown[]) {
  const query: Record<string, unknown> = {}
  for (const name of ['select', 'eq', 'gte', 'lt', 'not', 'order']) query[name] = () => query
  query.range = async () => ({ data, error: null })
  query.then = (resolve: (value: unknown) => unknown) => resolve({ data, error: null })
  return query
}

beforeEach(() => {
  vi.clearAllMocks()
  env.value = configured
  from.mockImplementation((name: string) => table(name === 'ai_providers' ? [{ model: 'seedream-model' }, { model: 'seedream-model' }] : []))
})

it('refuses missing and incorrect credentials without reading anything', async () => {
  for (const token of ['', 'Bearer wrong']) expect((await GET(req(token))).status).toBe(401)
  expect(from).not.toHaveBeenCalled()
  expect(usage).not.toHaveBeenCalled()
})

it('skips without its three settings', async () => {
  env.value = { CRON_SECRET: 'local-cron-fixture' }
  expect(await (await GET(req('Bearer local-cron-fixture'))).json()).toEqual({ skipped: 'not_configured' })
  expect(usage).not.toHaveBeenCalled()
})

it('asks Ark for our Ark models only, and answers 500 with one alert when Ark refuses', async () => {
  usage.mockResolvedValueOnce(new Map())
  expect((await GET(req('Bearer local-cron-fixture'))).status).toBe(200)
  expect(usage).toHaveBeenCalledWith(expect.objectContaining({ apikeyId: 'key-id', models: ['seedream-model'] }), expect.anything())
  usage.mockRejectedValueOnce(new Error('GetInferenceUsage HTTP 403'))
  expect((await GET(req('Bearer local-cron-fixture'))).status).toBe(500)
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ error: 'GetInferenceUsage HTTP 403' }))
})
