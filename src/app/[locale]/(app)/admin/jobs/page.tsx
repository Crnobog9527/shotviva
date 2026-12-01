import type { Metadata } from 'next'

import { AdminPage, DASHBOARD_DAYS, JOBS_COPY, JobsView, listJobs, listStuckJobs, listTemplateOptions, loadDashboardStats, loadJobsSummary, parseJobFilters, resolveUserScope } from '@/core/admin'
import { createAdminSupabase, requireAdmin } from '@/core/auth'
import { GENERATION_COST_USD } from '@/modules/image'

import { listStalePhotos } from '@/core/poster/stale-photos'

import { compensateJobAction, compensateJobsAction, refundStalePhotosAction, refundStuckAction, viewWorkAction } from './actions'

// /admin/jobs (ARCHITECTURE §10): every generation job, filtered and keyset-paged, plus the
// per-model / resolution counts and real cost from admin_dashboard_stats (T33; the constant
// only estimates pre-T33 jobs); stuck jobs
// (T25) and dangling 拍照识别 runs (§5.3) on top, with view / compensate on each row, a summary of
// the filtered set and batch compensation (2026-12).
export const instant = false

export const metadata: Metadata = { title: JOBS_COPY.title }

export default async function AdminJobsPage({ searchParams }: PageProps<'/[locale]/admin/jobs'>) {
  await requireAdmin()
  const filters = parseJobFilters(await searchParams)
  const db = createAdminSupabase()
  // The user search runs once; the page and the summary of the whole filtered set share it.
  const scope = await resolveUserScope(db, filters.user)
  const [page, summary, templates, stats, stuck, photos] = await Promise.all([
    listJobs(db, filters, { scope }),
    loadJobsSummary(db, filters, scope.ids),
    listTemplateOptions(db),
    loadDashboardStats(db),
    listStuckJobs(db),
    listStalePhotos(db),
  ])
  return (
    <AdminPage title={JOBS_COPY.title}>
      <JobsView
        filters={filters}
        page={page}
        summary={summary}
        templates={templates}
        usage={{ days: DASHBOARD_DAYS, rows: stats.by_model }}
        unitCost={GENERATION_COST_USD}
        support={{ stuck, refundStuck: refundStuckAction, photos, refundPhotos: refundStalePhotosAction, actions: { view: viewWorkAction, compensate: compensateJobAction, compensateMany: compensateJobsAction } }}
      />
    </AdminPage>
  )
}
