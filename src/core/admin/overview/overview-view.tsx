import type { UnitCost } from '../jobs/cost'
import type { RevenueStats } from '../orders/revenue'
import { CostSection } from './cost-section'
import type { DashboardStats } from './stats'
import { RevenueTrend, TrendChart } from './trend-chart'

type Props = {
  stats: DashboardStats
  revenue: RevenueStats
  // Old per-image constant for pre-T33 jobs (modules/image GENERATION_COST_USD).
  unitCost: UnitCost
}

export function OverviewView({ stats, revenue, unitCost }: Props) {
  return (
    <div className="grid gap-6">
      <TrendChart trend={stats.trend} days={stats.days} />
      <RevenueTrend trend={revenue.trend} days={revenue.days} />
      <CostSection stats={stats} unitCost={unitCost} />
    </div>
  )
}
