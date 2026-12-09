'use client'

import type { ReactNode } from 'react'

import { Button } from '@/core/ui/button'
import { CopyText } from '@/core/ui/copy-text'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/core/ui/dialog'

import { formatBeijing } from '../shell/format'
import { JobActions, type JobSupportActions } from '../support-ui'
import { UserLink } from '../users-ui/user-link'
import { BOARD_COPY } from './board-copy'
import { CompensationBadge } from './compensation-badge'
import { JOBS_COPY } from './copy'
import type { UnitCost } from './cost'
import { filtersHref } from './filters'
import { CostCell, seconds, StatusBlock, supportJob } from './job-cells'
import type { AdminJob } from './job-row'
import { JobToggles } from './job-toggles'

const COPY = BOARD_COPY.drawer

type Props = { job: AdminJob; actions: JobSupportActions; unitCost: UnitCost; onClose: () => void }

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 border-b border-border py-2 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

function Compensation({ job }: { job: AdminJob }) {
  if (job.compensation) return <CompensationBadge compensation={job.compensation} />
  return <span className="text-muted-foreground">{job.orgPaid ? COPY.orgPaid : COPY.notCompensated}</span>
}

// Everything about one job without leaving the list (ARCHITECTURE §10「出图记录」): a panel on the
// right on a computer, the whole screen on a phone. 查看 and 补偿 are the row's own actions.
export function JobDrawer({ job, actions, unitCost, onClose }: Props) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="top-0 left-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:max-w-none md:left-auto md:right-0 md:w-[480px] md:border-l"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="grid gap-1">
            <DialogTitle className="font-mono text-base">{COPY.title(job.ref)}</DialogTitle>
            <DialogDescription className="font-mono text-xs">{formatBeijing(job.createdAt)}</DialogDescription>
          </div>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {COPY.close}
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <StatusBlock job={job} />
            <JobActions job={supportJob(job)} actions={actions} />
          </div>
          <dl>
            <Row label={COPY.fields.jobId}>
              <CopyText value={job.id} label={JOBS_COPY.copyRef} copied={JOBS_COPY.copied} className="text-xs" />
            </Row>
            <Row label={COPY.fields.user}>
              <UserLink userId={job.userId} className="font-mono text-xs">
                {job.userId}
              </UserLink>
              <a href={filtersHref({ user: job.userId }, null)} className="mt-1 block text-xs text-primary hover:underline">
                {COPY.userJobs}
              </a>
            </Row>
            <Row label={COPY.fields.template}>
              <span className="font-mono text-xs">{job.templateId}</span>
            </Row>
            <Row label={COPY.fields.toggles}>{job.toggles.length > 0 ? <JobToggles toggles={job.toggles} /> : COPY.noToggles}</Row>
            <Row label={COPY.fields.model}>
              <span className="font-mono text-xs">{job.model}</span>
            </Row>
            <Row label={COPY.fields.resolution}>
              <span className="font-mono uppercase">{job.resolution}</span> · {JOBS_COPY.sources[job.source]}
            </Row>
            <Row label={COPY.fields.duration}>{seconds(job.durationMs) || '—'}</Row>
            <Row label={COPY.fields.credits}>
              <span className="font-mono">{job.creditsCost}</span> · {JOBS_COPY.pools[job.creditPool]}
            </Row>
            <Row label={COPY.fields.cost}>
              <CostCell job={job} unitCost={unitCost} />
            </Row>
            {job.errorCode ? (
              <Row label={COPY.fields.error}>
                <span className="font-mono text-xs text-destructive">{job.errorCode}</span>
                {job.failureReason ? <span className="mt-1 block text-destructive">{job.failureReason}</span> : null}
              </Row>
            ) : null}
            {job.attemptLines.length ? (
              <Row label={COPY.fields.attempts}>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {job.attemptLines.map((line, index) => <li key={index}>{line}</li>)}
                </ul>
              </Row>
            ) : null}
            <Row label={COPY.fields.compensation}>
              <Compensation job={job} />
            </Row>
          </dl>
        </div>
      </DialogContent>
    </Dialog>
  )
}
