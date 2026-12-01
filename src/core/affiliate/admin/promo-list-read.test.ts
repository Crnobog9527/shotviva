import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'
import { promoSheetList } from './promo-list-read'

vi.mock('server-only', () => ({}))

// A table of `n` granted sheets of 10 credits each, served like PostgREST: at most 1,000 rows a request.
function fakeDb(n: number) {
  const ranges: [number, number][] = []
  const builder = (columns: string, opts?: { count?: string }) => {
    const filters: string[][] = []
    const self = {
      filter: (...f: string[]) => { filters.push(f); return self },
      order: () => self,
      range: async (from: number, to: number) => {
        if (columns.startsWith('status')) ranges.push([from, to])
        const end = Math.min(to, from + 999, n - 1)
        const data = Array.from({ length: Math.max(0, end - from + 1) }, () => ({ status: 'granted', total: 10, voided_at: null }))
        if (!columns.startsWith('status')) return { data: [], error: null, count: opts?.count ? n : null }
        return { data, error: null }
      },
    }
    return self
  }
  return { db: { from: () => ({ select: builder }) } as unknown as SupabaseClient, ranges }
}

it('adds up every matching sheet past the 1,000-row cap and counts pages from the exact count', async () => {
  const { db, ranges } = fakeDb(2500)
  const list = await promoSheetList(db, { month: '2026-12', page: 1 })
  expect(list.totals).toMatchObject({ count: 2500, granted: 25000, grantedCount: 2500, capped: false })
  expect(list.pages).toBe(Math.ceil(2500 / 30))
  expect(ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
})

it('stops at 5,000 rows and says the totals are capped', async () => {
  const { db, ranges } = fakeDb(7000)
  const list = await promoSheetList(db, { month: 'all', page: 1 })
  expect(list.totals).toMatchObject({ count: 7000, grantedCount: 5000, capped: true })
  expect(ranges).toHaveLength(5)
})
