'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'

import { EmptyState } from '../shell/admin-blocks'
import type { JobSupportActions } from '../support-ui'
import { useSelection } from '../users-ui/use-selection'
import { BatchCompensateDialog, type BatchCompensate } from './batch-compensate-dialog'
import { BOARD_COPY } from './board-copy'
import { JOBS_COPY } from './copy'
import type { UnitCost } from './cost'
import { JobCards } from './job-cards'
import { JobDrawer } from './job-drawer'
import type { AdminJob } from './job-row'
import { JobsTable } from './jobs-table'

const COPY = BOARD_COPY.batch

type Props = { jobs: AdminJob[]; unitCost: UnitCost; actions: JobSupportActions & { compensateMany: BatchCompensate } }

// The page of jobs: a table from md up, cards below; ticking rows shows the batch bar; a row (or
// card) opens the detail drawer. The drawer follows the job by id, so it shows the refreshed row
// after an action. Selection never outlives the page (useSelection).
export function JobsBoard({ jobs, unitCost, actions }: Props) {
  const selection = useSelection(jobs.map((job) => job.id))
  const [openId, setOpenId] = useState<string | null>(null)
  // The ticked jobs as they were when the batch dialog opened: the list may refresh under it.
  const [batch, setBatch] = useState<AdminJob[] | null>(null)
  const open = openId ? jobs.find((job) => job.id === openId) : undefined
  const picked = jobs.filter((job) => selection.has(job.id))
  return (
    <div className="grid gap-3">
      {picked.length > 0 ? (
        <div
          role="toolbar"
          aria-label={COPY.selected(picked.length)}
          className="z-20 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-popover/95 px-4 py-2 shadow-lg backdrop-blur-sm max-md:fixed max-md:inset-x-3 max-md:bottom-[calc(env(safe-area-inset-bottom)+12px)] md:sticky md:top-2"
        >
          <span className="text-sm font-medium tabular-nums">{COPY.selected(picked.length)}</span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" onClick={() => setBatch(picked)}>
              {COPY.compensate}
            </Button>
            <Button size="sm" variant="ghost" onClick={selection.clear}>
              {COPY.clear}
            </Button>
          </div>
        </div>
      ) : null}
      {/* An empty list never unmounts the dialogs below: a batch that compensates the last jobs
          of a 成功未补偿 view refreshes the list to nothing while its results are still showing. */}
      {jobs.length === 0 ? (
        <EmptyState title={JOBS_COPY.empty} />
      ) : (
        <>
          <div className="hidden md:block">
            <JobsTable jobs={jobs} actions={actions} unitCost={unitCost} selection={selection} onOpen={(job) => setOpenId(job.id)} />
          </div>
          <div className="md:hidden">
            <JobCards jobs={jobs} selection={selection} onOpen={(job) => setOpenId(job.id)} />
          </div>
        </>
      )}
      {open ? <JobDrawer job={open} actions={actions} unitCost={unitCost} onClose={() => setOpenId(null)} /> : null}
      {batch ? (
        <BatchCompensateDialog
          jobs={batch}
          run={actions.compensateMany}
          onClose={(changed) => {
            setBatch(null)
            if (changed) selection.clear()
          }}
        />
      ) : null}
    </div>
  )
}
