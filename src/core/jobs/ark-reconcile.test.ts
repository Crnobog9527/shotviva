import { describe, expect, it, vi } from 'vitest'

import { arkHourlyImages, hourlyImages, hourOf } from '@/core/volc/ark-usage'

import { compareDay, hintHours, previousBeijingDay, runArkReconcile } from './ark-reconcile'

type Row = { id: string; created_at: string; resolution: string; aspect_ratio: string; provider_usage: unknown }

function db(tables: Partial<Record<'generation_jobs' | 'admin_test_runs', Row[]>>) {
  const orders: string[] = []
  const from = vi.fn((table: 'generation_jobs' | 'admin_test_runs') => {
    const query = {
      select: () => query, gte: () => query, lt: () => query, not: () => query,
      order: (column: string) => { orders.push(column); return query },
      range: async () => ({ data: tables[table] ?? [], error: null }),
    }
    return query
  })
  return { client: { from } as never, from, orders }
}

const row = (created_at: string, images = 1, resolution = '2k'): Row => ({ id: created_at, created_at, resolution, aspect_ratio: '1:1', provider_usage: { generated_images: images } })
const NOW = () => new Date('2026-12-10T01:30:00Z')

describe('reading GetInferenceUsage (seedream recovery E)', () => {
  it('takes the Beijing day before now', () => {
    expect(previousBeijingDay(NOW())).toEqual({ day: '2026-12-09', from: '2026-12-08T16:00:00.000Z', to: '2026-12-09T16:00:00.000Z' })
    expect(previousBeijingDay(new Date('2026-12-09T17:00:00Z')).day).toBe('2026-12-09')
  })

  it('reads the hour in every shape Ark may use, in Beijing time', () => {
    expect(['2026-12-09 20:00:00', '2026-12-09T20:00', '2026120920', '20:00', '20', 20].map(hourOf)).toEqual([20, 20, 20, 20, 20, 20])
    expect(hourOf('2026-12-09T12:00:00Z')).toBe(20)
    expect(hourOf('2026-12-09T20:00:00+08:00')).toBe(20)
    expect([hourOf('bad'), hourOf('25'), hourOf(null)]).toEqual([null, null, null])
  })

  it('sums ImageCount by hour, so error calls (no output) do not count as images', () => {
    const body = { Result: { Fields: [{ Name: 'Hour' }, { Name: 'ReqCnt' }, { Name: 'ImageCount' }], Data: [['20', 9, '2'], ['20', 3, 0], [21, 1, 1]] } }
    expect([...hourlyImages(body)]).toEqual([[20, 2], [21, 1]])
  })

  it('rejects invalid counts rather than treating them as zero', () => {
    const Fields = [{ Name: 'Hour' }, { Name: 'ImageCount' }]
    for (const count of [undefined, null, '', ' ', false, -1, 1.5, 'bad']) {
      expect(() => hourlyImages({ Result: { Fields, Data: [['17', count]] } })).toThrow('not readable')
    }
  })

  it('throws, never reads as an empty day, when rows cannot be read', () => {
    const fields = [{ Name: 'Hour' }, { Name: 'ImageCount' }]
    expect(() => hourlyImages({ Result: { Fields: fields, Data: [['2026-12-09 at 8pm', 1]] } })).toThrow('not readable')
    expect(() => hourlyImages({ Result: { Fields: [{ Name: 'Hour' }, { Name: 'ReqCnt' }], Data: [['20', 1]] } })).toThrow('without Hour/ImageCount')
    expect([...hourlyImages({ Result: { Fields: fields, Data: [] } })]).toEqual([])
    expect(() => hourlyImages({ Result: { Fields: fields, Data: [['20', 1]], DataCount: 30 } })).toThrow('partial')
    expect(() => hourlyImages({ Result: { Fields: fields, DataCount: 2 } })).toThrow('partial')
    expect(() => hourlyImages({ ResponseMetadata: { Error: { Code: 'AccessDenied' } } })).toThrow()
  })

  it('reads a day without usage (Result with no Data, as production answered on 2026-12-11) as empty', () => {
    const fields = [{ Name: 'Hour' }, { Name: 'ImageCount' }]
    expect([...hourlyImages({ Result: { Fields: fields } })]).toEqual([])
    expect([...hourlyImages({ Result: { Fields: fields, Data: null, DataCount: 0 } })]).toEqual([])
    expect([...hourlyImages({ Result: { Fields: [], Data: [] } }, ['doubao-seedream-5-5-261028'])]).toEqual([])
  })

  it('counts only our models, named with or without their version', () => {
    const Fields = [{ Name: 'Hour' }, { Name: 'ModelName' }, { Name: 'ModelVersion' }, { Name: 'ImageCount' }]
    const Data = [['20', 'doubao-seedream-5-5', '261028', 1], ['20', 'doubao-seedream-5-5-261028', '', 1], ['21', 'doubao-seed-2-0', '260215', 999], ['21', 'doubao-seedream-5-5', '250101', 7]]
    expect([...hourlyImages({ Result: { Fields, Data } }, ['doubao-seedream-5-5-261028'])]).toEqual([[20, 2]])
    expect([...hourlyImages({ Result: { Fields, Data } }, ['doubao-seedream-5-5'])]).toEqual([[20, 1], [21, 7]])
    expect([...hourlyImages({ Result: { Fields, Data } })]).toEqual([[20, 2], [21, 1006]])
    expect(() => hourlyImages({ Result: { Fields: [{ Name: 'Hour' }, { Name: 'ImageCount' }], Data: [['20', 1]] } }, ['m'])).toThrow('without ModelName')
  })
})

describe('asking GetInferenceUsage', () => {
  it('filters on the key and pay-as-you-go only, and asks for the model columns unfiltered', async () => {
    const fetch = vi.fn(async (_url: string, init: { body: string }) => {
      void init
      return new Response(JSON.stringify({ Result: { Fields: [{ Name: 'Hour' }, { Name: 'ModelName' }, { Name: 'ImageCount' }] } }))
    })
    const hours = await arkHourlyImages(
      { credentials: { accessKeyId: 'AK', secretAccessKey: 'SK' }, apikeyId: 'key-1', models: ['doubao-seedream-5-5-261028'], day: '2026-12-10' },
      { fetch: fetch as never, now: NOW })
    expect([...hours]).toEqual([])
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      StartTime: '2026-12-10', EndTime: '2026-12-10', QueryInterval: 'Hour',
      Filters: [
        { Key: 'ApikeyID', Values: ['key-1'] }, { Key: 'BillingStatus', Values: ['normal'] },
        { Key: 'ModelName', Values: [] }, { Key: 'ModelVersion', Values: [] },
      ],
    })
  })
})

describe('comparing the day', () => {
  it('nets an image counted on each side of an hour boundary: no alert, no hint', () => {
    const ark = new Map([[20, 2], [21, 3]])
    const ours = new Map([[20, 3], [21, 2]])
    expect(compareDay('2026-12-09', ark, ours).over).toBe(false)
    expect(hintHours(ark, ours)).toEqual([])
  })

  it('tolerates one image across midnight, alerts on a real shortfall with the hours as hints', () => {
    const midnight = compareDay('2026-12-09', new Map([[0, 1], [9, 40]]), new Map([[9, 40]]))
    expect(midnight.over).toBe(false)
    const lost = compareDay('2026-12-09', new Map([[9, 40], [20, 7]]), new Map([[9, 40], [20, 4]]))
    expect(lost).toEqual({ over: true, mismatched: false, result: { day: '2026-12-09', ark: 47, ours: 44, extra: 3, hours: [{ hour: 20, ark: 7, ours: 4 }] } })
  })
})

describe('runArkReconcile', () => {
  it('counts billed images even when output tokens are zero, preserving the one-image tolerance', async () => {
    const Fields = ['ModelName', 'ModelVersion', 'Hour', 'OutputTokens', 'ImageCount', 'ReqCnt', 'InputImageCount'].map(Name => ({ Name }))
    const Data = [['model', 'v1', '17', '0', '5', '6', '10']]
    const alert = vi.fn(async () => {})
    const summary = await runArkReconcile({
      db: db({ generation_jobs: [row('2026-12-09T09:10:00Z', 4)] }).client,
      arkUsage: async () => hourlyImages({ Result: { Fields, Data, DataCount: 1 } }, ['model-v1']),
      alert, now: NOW,
    })
    expect(summary).toMatchObject({ ark: 5, ours: 4, extra: 1, hours: [] })
    expect(alert).not.toHaveBeenCalled()
  })

  it('counts users’ jobs and admin test runs, paged by created_at then id, and alerts once', async () => {
    const alert = vi.fn(async () => {})
    const tables = db({
      generation_jobs: [row('2026-12-09T12:10:00Z'), row('2026-12-09T12:40:00Z', 2)],
      admin_test_runs: [row('2026-12-09T12:50:00Z', 1, '1k')],
    })
    const summary = await runArkReconcile({ db: tables.client, arkUsage: async () => new Map([[20, 7]]), alert, now: NOW })
    expect(tables.from.mock.calls.map(([table]) => table)).toEqual(['generation_jobs', 'admin_test_runs'])
    expect(tables.orders).toEqual(['created_at', 'id', 'created_at', 'id'])
    expect(summary).toMatchObject({ day: '2026-12-09', ark: 7, ours: 4, extra: 3 })
    expect(alert).toHaveBeenCalledTimes(1)
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ kind: 'ark_reconcile', day: '2026-12-09', hours: [expect.objectContaining({ hour: 20 })] }))
  })

  it('is a no-op without credentials and stays quiet when the day matches', async () => {
    const alert = vi.fn(async () => {})
    expect(await runArkReconcile({ db: db({}).client, arkUsage: null, alert, now: NOW })).toEqual({ skipped: 'not_configured' })
    await runArkReconcile({ db: db({ generation_jobs: [row('2026-12-09T12:10:00Z')] }).client, arkUsage: async () => new Map([[20, 1]]), alert, now: NOW })
    expect(alert).not.toHaveBeenCalled()
  })

  it('alerts once when Ark cannot be read (a broken key must not fail silently), and still fails the run', async () => {
    const alert = vi.fn(async () => {})
    await expect(runArkReconcile({ db: db({}).client, arkUsage: async () => { throw new Error('GetInferenceUsage HTTP 401') }, alert, now: NOW })).rejects.toThrow('401')
    expect(alert).toHaveBeenCalledWith({ kind: 'ark_reconcile', day: '2026-12-09', error: 'GetInferenceUsage HTTP 401' })
  })

  it('Ark far below us means the filters matched nothing: a mismatch alert, not "all good"', async () => {
    const alert = vi.fn(async () => {})
    const rows = [row('2026-12-09T12:10:00Z'), row('2026-12-09T12:20:00Z'), row('2026-12-09T12:30:00Z')]
    await runArkReconcile({ db: db({ generation_jobs: rows }).client, arkUsage: async () => new Map(), alert, now: NOW })
    expect(alert).toHaveBeenCalledWith({ kind: 'ark_reconcile', day: '2026-12-09', mismatch: { ark: 0, ours: 3 } })
    alert.mockClear()
    await runArkReconcile({ db: db({ generation_jobs: rows }).client, arkUsage: async () => new Map([[20, 1]]), alert, now: NOW })
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ mismatch: { ark: 1, ours: 3 } }))
    alert.mockClear()
    // Two of ours and nothing at Ark: too few to call it a mismatch.
    await runArkReconcile({ db: db({ generation_jobs: rows.slice(0, 2) }).client, arkUsage: async () => new Map(), alert, now: NOW })
    expect(alert).not.toHaveBeenCalled()
  })

  it('alerts once when our own read fails too', async () => {
    const alert = vi.fn(async () => {})
    const broken = { from: () => { throw new Error('database unavailable') } } as never
    await expect(runArkReconcile({ db: broken, arkUsage: async () => new Map(), alert, now: NOW })).rejects.toThrow('database')
    expect(alert).toHaveBeenCalledWith({ kind: 'ark_reconcile', day: '2026-12-09', error: 'database unavailable' })
  })
})
