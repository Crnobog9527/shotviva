import { createAdminSupabase } from '@/core/auth'
import { logger } from '@/core/logger'

import type { UnitCost } from '../jobs/cost'
import { loadRevenueStats, type RevenueStats } from '../orders/revenue'
import { BandError } from './band-error'
import { OVERVIEW_COPY } from './copy'
import { OverviewView } from './overview-view'
import { DASHBOARD_DAYS, loadDashboardStats, type DashboardStats } from './stats'
import { StatusStrip } from './status-strip'

async function readBusiness(): Promise<{ stats: DashboardStats; revenue: RevenueStats } | null> {
  const db = createAdminSupabase()
  try {
    const [stats, revenue] = await Promise.all([loadDashboardStats(db), loadRevenueStats(db, DASHBOARD_DAYS)])
    return { stats, revenue }
  } catch (error) {
    logger.error('admin.workbench.business.failed', { error })
    return null
  }
}

// The existing figures, until band ② replaces them. Reads on its own, so a failure here shows a
// notice in place and leaves band ① alone.
export async function BusinessBand({ unitCost }: { unitCost: UnitCost }) {
  const data = await readBusiness()
  if (!data) return <BandError name={OVERVIEW_COPY.band.names.business} />
  return (
    <div className="grid gap-6">
      <StatusStrip />
      <OverviewView stats={data.stats} revenue={data.revenue} unitCost={unitCost} />
    </div>
  )
}
