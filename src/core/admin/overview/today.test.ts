import { describe, expect, it } from 'vitest'

import { buildTodayItems, QUIET_TODAY, todayCount, todayTotal } from './today'

const quiet = QUIET_TODAY

describe('buildTodayItems', () => {
  it('shows nothing when nothing is waiting', () => {
    expect(buildTodayItems(quiet)).toEqual([])
  })

  it('keeps only items with something to do, in urgency order, each with its filtered link', () => {
    const items = buildTodayItems({ ...quiet, stuckJobs: 2, promoSheets: 3, openTickets: 5, overdueTickets: 1 })
    expect(items.map((i) => [i.key, i.count])).toEqual([['promo-sheets', 3], ['tickets', 5], ['overdue-tickets', 1], ['stuck-jobs', 2]])
    expect(items[0]?.href).toBe('/admin/orgs?tab=promo&month=all&sheet=pending')
  })

  it('leaves out items whose feature is off (undefined)', () => {
    const items = buildTodayItems({ ...quiet, promoSheets: undefined, pendingRequests: undefined, pendingGallery: undefined, duePayouts: undefined, openTickets: 1 })
    expect(items.map((i) => i.key)).toEqual(['tickets'])
  })

  it('lists statements waiting for the money as two items, each linked to its own list (Owner 2026-12-03)', () => {
    const items = buildTodayItems({ ...quiet, dueOrgPayouts: 2, duePayouts: 3 })
    expect(items.map((i) => [i.key, i.count, i.href])).toEqual([
      ['org-payouts', 2, '/admin/orgs?tab=payouts&status=due'],
      ['payouts', 3, '/admin/affiliates?tab=payouts&status=due'],
    ])
    expect(buildTodayItems({ ...quiet, dueOrgPayouts: 0, duePayouts: 1 }).map((i) => i.key)).toEqual(['payouts'])
    expect(buildTodayItems({ ...quiet, dueOrgPayouts: undefined, duePayouts: undefined })).toEqual([])
  })

  it('keeps a failed read visible as an unknown count instead of hiding it', () => {
    const items = buildTodayItems({ ...quiet, newInquiries: null })
    expect(items).toEqual([{ key: 'inquiries', href: '/admin/inquiries', count: null }])
  })

  it('carries the nearest deadline on the disputes item only', () => {
    const due = '2026-12-05T08:00:00Z'
    const items = buildTodayItems({ ...quiet, disputesToAnswer: 2, nearestDisputeDue: due, duePayouts: 1 })
    expect(items.find((i) => i.key === 'disputes')?.dueBy).toBe(due)
    expect(items.find((i) => i.key === 'payouts')?.dueBy).toBeUndefined()
  })

  it('ignores a deadline when no dispute is waiting', () => {
    expect(buildTodayItems({ ...quiet, nearestDisputeDue: '2026-12-05T08:00:00Z' })).toEqual([])
  })
})

describe('today totals', () => {
  it('sums known counts and reads one by key', () => {
    const items = buildTodayItems({ ...quiet, openTickets: 4, newInquiries: 2, stuckJobs: null })
    expect(todayTotal(items)).toBe(6)
    expect(todayCount(items, 'tickets')).toBe(4)
    expect(todayCount(items, 'stuck-jobs')).toBe(0)
    expect(todayCount(items, 'gallery')).toBe(0)
  })
})
