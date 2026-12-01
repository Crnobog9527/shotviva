'use client'

import type { MouseEvent } from 'react'

import { Button } from '@/core/ui/button'
import { Checkbox } from '@/core/ui/checkbox'
import { CopyText } from '@/core/ui/copy-text'
import { cn } from '@/core/ui/cn'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { formatBeijing } from '../shell/format'
import { JobActions, type JobSupportActions } from '../support-ui'
import { UserLink } from '../users-ui/user-link'
import type { Selection } from '../users-ui/use-selection'
import { BOARD_COPY } from './board-copy'
import { CompensationBadge } from './compensation-badge'
import { JOBS_COPY as COPY } from './copy'
import type { UnitCost } from './cost'
import { CostCell, StatusBlock, supportJob } from './job-cells'
import type { AdminJob } from './job-row'
import { JobTogglesInline } from './job-toggles'

type Props = { jobs: AdminJob[]; actions: JobSupportActions; unitCost: UnitCost; selection: Selection; onOpen: (job: AdminJob) => void }

// Kept in view on the right while a narrow window scrolls the table sideways (T78).
const STICKY = 'sticky right-0 bg-background shadow-[inset_1px_0_0_var(--border)]'

const HEADS = ['createdAt', 'user', 'template', 'status', 'model', 'credits', 'cost', 'compensation', 'actions'] as const

// A click on the row opens the detail drawer, unless it landed on a control inside it.
const fromControl = (event: MouseEvent) => (event.target as HTMLElement).closest('a, button, input, [role="checkbox"], [role="dialog"]') !== null

function JobRow({ job, actions, unitCost, selection, onOpen }: Omit<Props, 'jobs'> & { job: AdminJob }) {
  const picked = selection.has(job.id)
  return (
    <TableRow data-state={picked ? 'selected' : undefined} className="cursor-pointer" onClick={(event) => !fromControl(event) && onOpen(job)}>
      <TableCell className="w-8">
        <Checkbox checked={picked} onCheckedChange={() => selection.toggle(job.id)} aria-label={BOARD_COPY.selectRow} />
      </TableCell>
      <TableCell className="whitespace-nowrap">
        <div className="font-mono text-xs">{formatBeijing(job.createdAt)}</div>
        <CopyText value={job.ref} label={COPY.copyRef} copied={COPY.copied} className="font-mono text-xs text-muted-foreground" />
      </TableCell>
      <TableCell>
        <UserLink userId={job.userId} className="font-mono text-xs">
          {job.userId.slice(0, 8)}
        </UserLink>
      </TableCell>
      <TableCell>
        <div className="max-w-72 truncate font-mono text-xs" title={job.templateId}>
          {job.templateId}
        </div>
        <JobTogglesInline toggles={job.toggles} />
      </TableCell>
      <TableCell>
        <StatusBlock job={job} />
      </TableCell>
      <TableCell className="text-xs">
        <div className="max-w-52 truncate font-mono" title={job.model}>
          {job.model}
        </div>
        <div className="text-muted-foreground">
          <span className="font-mono uppercase">{job.resolution}</span> · {COPY.sources[job.source]}
        </div>
      </TableCell>
      <TableCell className="font-mono text-xs whitespace-nowrap">
        {job.creditsCost} · {COPY.pools[job.creditPool]}
      </TableCell>
      <TableCell className="whitespace-nowrap">
        <CostCell job={job} unitCost={unitCost} />
      </TableCell>
      <TableCell>
        <CompensationBadge compensation={job.compensation} />
      </TableCell>
      <TableCell className={STICKY}>
        <div className="flex items-center">
          <Button size="sm" variant="ghost" onClick={() => onOpen(job)}>
            {BOARD_COPY.details}
          </Button>
          <JobActions job={supportJob(job)} actions={actions} />
        </div>
      </TableCell>
    </TableRow>
  )
}

export function JobsTable({ jobs, actions, unitCost, selection, onOpen }: Props) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">
            <Checkbox checked={selection.all ? true : selection.some ? 'indeterminate' : false} onCheckedChange={selection.toggleAll} aria-label={BOARD_COPY.selectAll} />
          </TableHead>
          {HEADS.map((column) => (
            <TableHead key={column} className={cn(column === 'actions' && STICKY)}>
              {COPY.columns[column]}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {jobs.map((job) => (
          <JobRow key={job.id} job={job} actions={actions} unitCost={unitCost} selection={selection} onOpen={onOpen} />
        ))}
      </TableBody>
    </Table>
  )
}
