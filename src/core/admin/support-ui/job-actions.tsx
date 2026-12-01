'use client'

import { useState, type ReactNode } from 'react'

import { Button } from '@/core/ui/button'

import { useAdminAction } from '../shell/use-admin-action'
import type { WorkLinks } from '../support/view-work'
import type { ActionValue } from '../templates/types'
import { ConfirmDialog } from './confirm-dialog'
import { SUPPORT_COPY } from './copy'
import { WorkDialog } from './work-dialog'

export type JobSupportActions = {
  view: (input: { jobId: string }) => Promise<ActionValue<WorkLinks>>
  compensate: (input: { jobId: string }) => Promise<ActionValue<{ applied: boolean }>>
}

// compensated: a job_compensations row exists (2047); orgPaid: 企业作品, never compensated.
export type SupportJob = {
  id: string
  status: 'running' | 'succeeded' | 'failed'
  creditsCost: number
  creditPool: 'free' | 'paid'
  compensated?: boolean
  orgPaid?: boolean
}

// Per-job buttons for the jobs list and the user detail: view the work (writes view_work to
// the audit log on the server) and, for a succeeded job, compensate it once: a compensated job
// shows 已补偿 instead of the button (the database refuses a second payout anyway).
// Without `compensate` only 查看 is offered (企业作品: compensating would credit the member's own
// balance for credits the org paid).
export function JobActions({ job, actions }: { job: SupportJob; actions: Pick<JobSupportActions, 'view'> & Partial<Pick<JobSupportActions, 'compensate'>> }) {
  const [open, setOpen] = useState<'compensate' | null>(null)
  const [links, setLinks] = useState<WorkLinks | null>(null)
  const { pending, error, notice, run, clearError } = useAdminAction()
  const compensateAction = actions.compensate
  const compensate = () =>
    compensateAction &&
    run(
      () => compensateAction({ jobId: job.id }),
      (result) => {
        setOpen(null)
        return result.applied ? SUPPORT_COPY.compensate.done : SUPPORT_COPY.compensate.already
      },
    )
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => actions.view({ jobId: job.id }), setLinks)}>
        {SUPPORT_COPY.view.button}
      </Button>
      <CompensateSlot job={job} done={notice === SUPPORT_COPY.compensate.done || notice === SUPPORT_COPY.compensate.already}>
        {compensateAction ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              clearError()
              setOpen('compensate')
            }}
          >
            {SUPPORT_COPY.compensate.button}
          </Button>
        ) : null}
      </CompensateSlot>
      {notice ? <span className="text-xs text-success">{notice}</span> : null}
      {error && open === null ? <span className="text-xs text-destructive">{error}</span> : null}
      {open === 'compensate' ? (
        <ConfirmDialog
          title={SUPPORT_COPY.compensate.title}
          body={SUPPORT_COPY.compensate.body(job.creditsCost, SUPPORT_COPY.pools[job.creditPool])}
          confirm={SUPPORT_COPY.compensate.confirm}
          pending={pending}
          error={error}
          onCancel={() => setOpen(null)}
          onConfirm={compensate}
        />
      ) : null}
      {links ? <WorkDialog links={links} onClose={() => setLinks(null)} /> : null}
    </div>
  )
}

// What sits where 补偿 goes: nothing for a job that did not succeed, 已补偿 once paid (or right
// after this click, before the list reloads), 企业作品 for an org-paid job, else the button.
function CompensateSlot({ job, done, children }: { job: SupportJob; done: boolean; children: ReactNode }) {
  if (job.status !== 'succeeded') return null
  if (job.compensated || done) return <span className="px-2 text-xs text-muted-foreground">{SUPPORT_COPY.compensate.compensated}</span>
  if (job.orgPaid) {
    return (
      <span className="px-2 text-xs text-muted-foreground" title={SUPPORT_COPY.compensate.orgPaidHint}>
        {SUPPORT_COPY.compensate.orgPaid}
      </span>
    )
  }
  return children
}
