'use client'

import { Checkbox } from '@/core/ui/checkbox'
import { cn } from '@/core/ui/cn'

import { formatBeijing } from '../shell/format'
import type { Selection } from '../users-ui/use-selection'
import { BOARD_COPY } from './board-copy'
import { CompensationBadge } from './compensation-badge'
import { JOBS_COPY as COPY } from './copy'
import { StatusBlock } from './job-cells'
import type { AdminJob } from './job-row'
import { JobTogglesInline } from './job-toggles'

type Props = { jobs: AdminJob[]; selection: Selection; onOpen: (job: AdminJob) => void }

// Below md: one card per job with what triage needs; tapping it opens the detail drawer, where
// the actions are. Nothing scrolls sideways.
export function JobCards({ jobs, selection, onOpen }: Props) {
  return (
    <div className="grid gap-2">
      <label className="flex items-center gap-3 px-1 text-sm text-muted-foreground">
        <Checkbox checked={selection.all ? true : selection.some ? 'indeterminate' : false} onCheckedChange={selection.toggleAll} />
        {BOARD_COPY.selectAll}
      </label>
      <ul className="grid gap-2">
        {jobs.map((job) => (
          <li key={job.id} className={cn('grid grid-cols-[auto_1fr] gap-3 rounded-lg border border-border p-3', selection.has(job.id) && 'bg-muted/60')}>
            <Checkbox className="mt-1" checked={selection.has(job.id)} onCheckedChange={() => selection.toggle(job.id)} aria-label={BOARD_COPY.selectRow} />
            <button type="button" onClick={() => onOpen(job)} className="grid min-w-0 gap-2 text-left">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs">{job.templateId}</div>
                  <JobTogglesInline toggles={job.toggles} />
                </div>
                <StatusBlock job={job} />
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="font-mono">{formatBeijing(job.createdAt)}</span>
                <span className="font-mono">{job.ref}</span>
                <span className="font-mono">{job.userId.slice(0, 8)}</span>
                <span className="font-mono text-foreground">
                  {job.creditsCost} · {COPY.pools[job.creditPool]}
                </span>
                <span className="font-mono uppercase">{job.resolution}</span>
              </div>
              <CompensationBadge compensation={job.compensation} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
