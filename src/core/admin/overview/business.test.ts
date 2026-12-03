import { describe, expect, it } from 'vitest'

import { buildBusinessWindows } from './business'

const base = { signups: 4, jobs: 10, succeeded: 8, failed: 2, free_credits_used: 0, paid_credits_used: 0, new_paying_users: 1, uncosted: 0, legacy: {}, since: '' }
const stats = {
  windows: [
    { ...base, key: 'today' as const, cost_usd: 1.5 },
    { ...base, key: '7d' as const, cost_usd: 10, uncosted: 3 },
    { ...base, key: 'period' as const, cost_usd: 0 },
  ],
}
const revenue = {
  windows: [
    { key: 'today' as const, since: '', purchases: 2, revenue_usd: 6 },
    { key: '7d' as const, since: '', purchases: 5, revenue_usd: 5 },
  ],
}

describe('buildBusinessWindows', () => {
  const [today, week, month] = buildBusinessWindows(stats, revenue)

  it('takes revenue from admin_revenue_stats and cost from the dashboard stats', () => {
    expect(today).toMatchObject({ revenueUsd: 6, purchases: 2, costUsd: 1.5, marginUsd: 4.5, marginRate: 0.75 })
  })

  it('shows a negative margin as it is', () => {
    expect(week).toMatchObject({ marginUsd: -5, marginRate: -1, uncosted: 3 })
  })

  it('has no revenue and no margin when the revenue read lacks the window', () => {
    expect(month).toMatchObject({ revenueUsd: null, marginUsd: null, marginRate: null, purchases: 0 })
  })

  it('computes the success rate over finished jobs only', () => {
    expect(today?.successRate).toBeCloseTo(0.8)
    const [empty] = buildBusinessWindows({ windows: [{ ...base, key: 'today', succeeded: 0, failed: 0, cost_usd: 0 }] }, revenue)
    expect(empty?.successRate).toBeNull()
  })
})
