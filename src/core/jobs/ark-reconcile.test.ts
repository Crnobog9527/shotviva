import { describe, expect, it, vi } from 'vitest'

import { hourlyRequests, hourOf } from '@/core/volc/ark-usage'

import { gapsOf, previousBeijingDay, runArkReconcile } from './ark-reconcile'

function db(rows: Array<{ created_at: string; provider_usage: unknown }>) {
  const query = {
    select: () => query, gte: () => query, lt: () => query, not: () => query, order: () => query,
    range: async () => ({ data: rows, error: null }),
  }
  return { from: vi.fn(() => query) } as never
}

describe('Ark reconciliation (seedream recovery E)', () => {
  it('takes the Beijing day before now', () => {
    expect(previousBeijingDay(new Date('2026-12-10T01:30:00Z'))).toEqual({
      day: '2026-12-09', from: '2026-12-08T16:00:00.000Z', to: '2026-12-09T16:00:00.000Z',
    })
    expect(previousBeijingDay(new Date('2026-12-09T17:00:00Z')).day).toBe('2026-12-09')
  })

  it('reads GetInferenceUsage rows by the Hour and ReqCnt columns', () => {
    const body = { Result: { Fields: [{ Name: 'Day' }, { Name: 'Hour' }, { Name: 'ReqCnt' }], Data: [['2026-12-09', '2026-12-09 20:00:00', '7'], ['2026-12-09', '21', 3], ['x', 'bad', 1]] } }
    expect([...hourlyRequests(body)]).toEqual([[20, 7], [21, 3]])
    expect(hourOf('2026-12-09 05:00:00')).toBe(5)
    expect(() => hourlyRequests({ Result: { Fields: [{ Name: 'Day' }], Data: [] } })).toThrow()
  })

  it('lists the hours where Ark billed more images than our jobs recorded', () => {
    expect(gapsOf(new Map([[20, 7], [21, 3], [9, 1]]), new Map([[20, 5], [21, 3], [9, 2]]))).toEqual([{ hour: 20, ark: 7, ours: 5 }])
  })

  it('alerts once with the gaps, counting our images by Beijing hour', async () => {
    const alert = vi.fn(async () => {})
    const rows = [
      { created_at: '2026-12-09T12:10:00Z', provider_usage: { generated_images: 1 } },
      { created_at: '2026-12-09T12:40:00Z', provider_usage: { generated_images: 2 } },
    ]
    const summary = await runArkReconcile({
      db: db(rows), arkUsage: async () => new Map([[20, 5]]), alert, now: () => new Date('2026-12-10T01:30:00Z'),
    })
    expect(summary).toEqual({ day: '2026-12-09', ark: 5, ours: 3, gaps: [{ hour: 20, ark: 5, ours: 3 }] })
    expect(alert).toHaveBeenCalledWith({ kind: 'ark_reconcile', day: '2026-12-09', ark: 5, ours: 3, gaps: [{ hour: 20, ark: 5, ours: 3 }] })
  })

  it('is a no-op without credentials and stays quiet when everything matches', async () => {
    const alert = vi.fn(async () => {})
    expect(await runArkReconcile({ db: db([]), arkUsage: null, alert, now: () => new Date() })).toEqual({ skipped: 'not_configured' })
    await runArkReconcile({ db: db([{ created_at: '2026-12-09T12:10:00Z', provider_usage: { generated_images: 1 } }]), arkUsage: async () => new Map([[20, 1]]), alert, now: () => new Date('2026-12-10T01:30:00Z') })
    expect(alert).not.toHaveBeenCalled()
  })
})
