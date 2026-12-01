import Link from 'next/link'

import type { ModelUsage } from '../overview/stats'
import type { StuckJob } from '../support/stuck-jobs'
import type { StalePhoto } from '../../poster/stale-photos'
import { StalePhotosPanel, StuckJobsPanel, type JobSupportActions, type RefundStalePhotos, type RefundStuck } from '../support-ui'
import type { BatchCompensate } from './batch-compensate-dialog'
import { BOARD_COPY } from './board-copy'
import { JOBS_COPY as COPY } from './copy'
import { filtersHref, type JobFilters } from './filters'
import { JobsBoard } from './jobs-board'
import { JobsFilters } from './jobs-filters'
import { JobsSummaryBar } from './jobs-summary'
import { ModelStats } from './model-stats'
import type { JobsPage } from './repository'
import type { JobsSummary } from './summary'

type Props = {
  filters: JobFilters
  page: JobsPage
  summary: JobsSummary
  templates: { id: string; name: string }[]
  usage: { days: number; rows: ModelUsage[] }
  unitCost: Readonly<Record<string, number>>
  // photos: charged 拍照识别 runs pending past 10 minutes (§5.3), refunded together.
  support: { stuck: StuckJob[]; refundStuck: RefundStuck; photos: StalePhoto[]; refundPhotos: RefundStalePhotos; actions: JobSupportActions & { compensateMany: BatchCompensate } }
}

// What the user filter could not resolve: nobody, or more people than one page of users.
function userNote(filters: JobFilters, page: JobsPage): string | null {
  if (!filters.user) return null
  if (page.userTooMany) return BOARD_COPY.userTooMany
  return page.items.length === 0 && !filters.cursor ? BOARD_COPY.userNone : null
}

// 出图记录 (ARCHITECTURE §10): what needs action first (stuck jobs, dangling 拍照识别), then the
// filters, the filtered set's summary, the page of jobs with batch actions, paging, and the
// per-model statistics, which do not follow the filters.
export function JobsView({ filters, page, summary, templates, usage, unitCost, support }: Props) {
  return (
    <div className="grid gap-6">
      <StuckJobsPanel jobs={support.stuck} refund={support.refundStuck} />
      <StalePhotosPanel photos={support.photos} refund={support.refundPhotos} />
      <JobsFilters filters={filters} templates={templates} userNote={summary.jobs === 0 ? userNote(filters, page) : page.userTooMany ? BOARD_COPY.userTooMany : null} />
      <JobsSummaryBar summary={summary} filters={filters} />
      <JobsBoard jobs={page.items} unitCost={unitCost} actions={support.actions} />
      <div className="flex gap-4 text-sm">
        {filters.cursor ? (
          <Link href={filtersHref(filters, null)} className="text-primary hover:underline">
            {COPY.first}
          </Link>
        ) : null}
        {page.nextCursor ? (
          <Link href={filtersHref(filters, page.nextCursor)} className="text-primary hover:underline">
            {COPY.next}
          </Link>
        ) : null}
      </div>
      <ModelStats usage={usage.rows} days={usage.days} unitCost={unitCost} />
    </div>
  )
}
