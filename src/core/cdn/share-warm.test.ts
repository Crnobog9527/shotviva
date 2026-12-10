import { beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ value: { VERCEL_ENV: 'production' as string | undefined } }))
const afterTasks = vi.hoisted(() => [] as (() => Promise<void>)[])
vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({ after: (task: () => Promise<void>) => afterTasks.push(task) }))
vi.mock('@/core/env', () => ({ serverEnv: () => env.value }))
vi.mock('@/core/site-url', () => ({ appOrigin: 'https://site.test' }))
vi.mock('@/core/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { logger } from '@/core/logger'

import { recentSharePaths, SHARE_WARM_DAYS, SHARE_WARM_PER_KIND, warmSharePage } from './share-warm'

// A query builder that records what was asked of each table and answers with fixed rows.
function fakeDb(rows: Record<string, { id: string }[]>, error: unknown = null) {
  const calls: { table: string; steps: [string, unknown[]][] }[] = []
  const db = {
    from(table: string) {
      const call = { table, steps: [] as [string, unknown[]][] }
      calls.push(call)
      const builder = {
        select: (...args: unknown[]) => (call.steps.push(['select', args]), builder),
        gte: (...args: unknown[]) => (call.steps.push(['gte', args]), builder),
        is: (...args: unknown[]) => (call.steps.push(['is', args]), builder),
        order: (...args: unknown[]) => (call.steps.push(['order', args]), builder),
        limit: (...args: unknown[]) => (call.steps.push(['limit', args]), builder),
        returns: () => Promise.resolve({ data: error ? null : rows[table] ?? [], error }),
      }
      return builder
    },
  }
  return { db: db as never, calls }
}

beforeEach(() => {
  env.value = { VERCEL_ENV: 'production' }
  afterTasks.length = 0
  vi.restoreAllMocks()
})

describe('recentSharePaths', () => {
  it('reads only the ids of live links from the last week, newest first, a few of each kind', async () => {
    const now = new Date('2026-12-10T12:00:00Z')
    const { db, calls } = fakeDb({ template_shares: [{ id: 'abcdef123456' }], work_shares: [{ id: '0123456789abcdef0123456789abcdef' }] })
    const paths = await recentSharePaths(db, now)
    expect(paths).toEqual(['/s/t/abcdef123456', '/zh/s/t/abcdef123456', '/s/w/0123456789abcdef0123456789abcdef', '/zh/s/w/0123456789abcdef0123456789abcdef'])
    expect(calls.map((call) => call.table)).toEqual(['template_shares', 'work_shares'])
    const since = new Date(now.getTime() - SHARE_WARM_DAYS * 86_400_000).toISOString()
    for (const call of calls) {
      expect(call.steps).toEqual([
        ['select', ['id']],
        ['gte', ['created_at', since]],
        ['is', ['revoked_at', null]],
        ['order', ['created_at', { ascending: false }]],
        ['limit', [SHARE_WARM_PER_KIND]],
      ])
    }
  })

  it('throws on a failed read (the cron then warms the public pages only)', async () => {
    const { db } = fakeDb({}, { message: 'boom' })
    await expect(recentSharePaths(db)).rejects.toThrow('template_shares read failed')
  })
})

describe('warmSharePage', () => {
  it('asks once for the new page after the response, without a cookie or ?ref=', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html></html>', { status: 200 }))
    warmSharePage('/zh/s/t/abcdef123456')
    expect(spy).not.toHaveBeenCalled()
    expect(afterTasks).toHaveLength(1)
    await afterTasks[0]()
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://site.test/zh/s/t/abcdef123456')
    const headers = new Headers(init.headers)
    expect(headers.has('cookie')).toBe(false)
    expect(headers.has('rsc')).toBe(false)
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it('logs a failure by kind and status only, never the link', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 500 }))
    warmSharePage('/s/w/0123456789abcdef0123456789abcdef')
    await afterTasks[0]()
    expect(logger.warn).toHaveBeenCalledWith('cdn.share_warm_failed', { kind: 'work', status: 500 })
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain('0123456789abcdef')
  })

  it('does nothing outside production', () => {
    env.value = { VERCEL_ENV: 'preview' }
    const spy = vi.spyOn(globalThis, 'fetch')
    warmSharePage('/s/t/abcdef123456')
    expect(afterTasks).toHaveLength(0)
    expect(spy).not.toHaveBeenCalled()
  })
})
