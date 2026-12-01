import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'

import { loadOrgHeld } from './promo-month'

vi.mock('server-only', () => ({}))

// `n` active members holding 2 paid and 3 promotion credits each, served at most 1,000 rows a request.
function fakeDb(n: number) {
  const ranges: [number, number][] = []
  const self = {
    select: () => self, eq: () => self, order: () => self,
    range: async (from: number, to: number) => {
      ranges.push([from, to])
      const count = Math.max(0, Math.min(to, n - 1) - from + 1)
      return { data: Array.from({ length: count }, () => ({ held_credits: 2, held_promo_credits: 3 })), error: null }
    },
  }
  return { db: { from: () => self } as unknown as SupabaseClient, ranges }
}

it('adds up every active member, past the 100-row member list and the 1,000-row request cap', async () => {
  const { db, ranges } = fakeDb(2345)
  expect(await loadOrgHeld(db, 'org')).toEqual({ paid: 4690, promo: 7035 })
  expect(ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
})

it('reads once for a small org', async () => {
  const { db, ranges } = fakeDb(150)
  expect(await loadOrgHeld(db, 'org')).toEqual({ paid: 300, promo: 450 })
  expect(ranges).toHaveLength(1)
})
