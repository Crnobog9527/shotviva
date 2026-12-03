import type { RevenueStats } from '../orders/revenue'
import { successRate, type DashboardStats, type StatsWindow } from './stats'

// Band ②: one column per window (today / 7 days / 30 days), one definition per metric.
// Revenue is admin_revenue_stats: net of tax and refunds, the same figure as 订单与收入.
// Cost is the real recorded cost (admin_dashboard_stats.cost_usd); old jobs without a recorded
// cost are not in it, so margin is "recorded revenue minus recorded cost" and says so.

export type BusinessWindow = {
  key: StatsWindow['key']
  signups: number
  newPaying: number
  /** null: the revenue read had no matching window. */
  revenueUsd: number | null
  purchases: number
  jobs: number
  succeeded: number
  failed: number
  successRate: number | null
  costUsd: number
  /** Jobs whose cost could not be worked out (not in costUsd). */
  uncosted: number
  marginUsd: number | null
  /** Margin over revenue; null with no revenue. */
  marginRate: number | null
}

export function buildBusinessWindows(stats: Pick<DashboardStats, 'windows'>, revenue: Pick<RevenueStats, 'windows'>): BusinessWindow[] {
  return stats.windows.map((window) => {
    const money = revenue.windows.find((w) => w.key === window.key)
    const revenueUsd = money ? money.revenue_usd : null
    const marginUsd = revenueUsd === null ? null : revenueUsd - window.cost_usd
    return {
      key: window.key,
      signups: window.signups,
      newPaying: window.new_paying_users,
      revenueUsd,
      purchases: money ? money.purchases : 0,
      jobs: window.jobs,
      succeeded: window.succeeded,
      failed: window.failed,
      successRate: successRate(window),
      costUsd: window.cost_usd,
      uncosted: window.uncosted,
      marginUsd,
      marginRate: marginUsd !== null && revenueUsd !== null && revenueUsd > 0 ? marginUsd / revenueUsd : null,
    }
  })
}
