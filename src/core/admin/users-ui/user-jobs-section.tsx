'use client'

import Link from 'next/link'
import { useMemo } from 'react'

import { Button } from '@/core/ui/button'

import { filtersHref } from '../jobs/filters'
import type { JobsPage } from '../jobs/repository'
import type { JobSupportActions } from '../support-ui'
import { USERS_COPY as COPY } from './copy'
import { useUserJobs, type UserJobsLoader } from './use-user-jobs'
import { UserJobsFilters } from './user-jobs-filters'
import { UserJobsTable } from './user-tables'

type Props = { userId: string; initial: JobsPage; load: UserJobsLoader; actions: JobSupportActions; highlight?: string }

// The user's whole 出图记录 in the dialog (ARCHITECTURE §10.a): filtered and paged 30 at a time
// with the same read as /admin/jobs, which the link opens pre-filtered to this user.
export function UserJobsSection({ userId, initial, load, actions, highlight }: Props) {
  const jobs = useUserJobs(userId, initial, load)
  const { refetch } = jobs
  // After a compensation the dialog reads its first page again; a filtered view reads itself.
  const jobActions = useMemo<JobSupportActions>(
    () => ({
      view: actions.view,
      compensate: async (input) => {
        const result = await actions.compensate(input)
        if (result.ok) refetch()
        return result
      },
    }),
    [actions, refetch],
  )
  const { filters, page } = jobs
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{COPY.detail.jobs}</h3>
        <Link href={filtersHref({ ...filters, cursor: undefined, user: userId }, null)} className="text-sm text-primary hover:underline">
          {COPY.detail.jobsOpenAll}
        </Link>
      </div>
      <UserJobsFilters filters={filters} pending={jobs.pending} onApply={jobs.applyFilters} />
      {jobs.failed ? <p role="alert" className="text-sm text-destructive">{jobs.failed}</p> : null}
      <div aria-busy={jobs.pending} className={jobs.pending ? 'opacity-60 transition-opacity' : undefined}>
        <UserJobsTable jobs={page.items} actions={jobActions} highlight={highlight} />
      </div>
      <div className="flex gap-2">
        {filters.cursor ? (
          <Button size="sm" variant="ghost" disabled={jobs.pending} onClick={() => jobs.goTo(null)}>
            {COPY.detail.firstPage}
          </Button>
        ) : null}
        {page.nextCursor ? (
          <Button size="sm" variant="ghost" disabled={jobs.pending} onClick={() => jobs.goTo(page.nextCursor)}>
            {COPY.detail.nextPage}
          </Button>
        ) : null}
      </div>
    </section>
  )
}
