import { createAdminSupabase } from '@/core/auth'
import { logger } from '@/core/logger'

import type { UnitCost } from '../jobs/cost'
import { loadRevenueStats, type RevenueStats } from '../orders/revenue'
import { BandError } from './band-error'
import { buildBusinessWindows } from './business'
import { BusinessTable, OrgNote } from './business-table'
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

// Band ②: the metric table, status items, then the existing trends and cost detail. Reads on its own, so a failure here shows a
// notice in place and leaves band ① alone.
export async function BusinessBand({ unitCost }: { unitCost: UnitCost }) {
  const data = await readBusiness()
  if (!data) return <BandError name={OVERVIEW_COPY.band.names.business} />
  return (
    <section className="grid gap-6" aria-label={OVERVIEW_COPY.business.title}>
      <div className="grid gap-2">
        <h2 className="text-base font-semibold">{OVERVIEW_COPY.business.title}</h2>
        <p className="text-xs text-muted-foreground">{OVERVIEW_COPY.timezone}</p>
        <BusinessTable windows={buildBusinessWindows(data.stats, data.revenue)} days={data.stats.days} />
      </div>
      <StatusStrip />
      <OrgNote />
      <OverviewView stats={data.stats} revenue={data.revenue} unitCost={unitCost} />
    </section>
  )
}
