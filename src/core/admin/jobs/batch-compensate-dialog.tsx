'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'

import { useAdminAction } from '../shell/use-admin-action'
import type { BatchCompensateResult } from '../support/batch-compensate'
import { SUPPORT_COPY } from '../support-ui/copy'
import type { ActionValue } from '../templates/types'
import { planRows, resultRows, type BatchOutcome, type BatchRow } from './batch-outcomes'
import { BOARD_COPY } from './board-copy'
import { compensable } from './job-cells'
import type { AdminJob } from './job-row'

const COPY = BOARD_COPY.batch

export type BatchCompensate = (input: { jobIds: string[] }) => Promise<ActionValue<BatchCompensateResult[]>>

type Props = { jobs: AdminJob[]; run: BatchCompensate; onClose: (changed: boolean) => void }

// Both steps list every selected job: before confirming, which will be paid and why each other one
// is skipped; after, each job's outcome. The server decides again job by job for the ones sent.
export function BatchCompensateDialog({ jobs, run, onClose }: Props) {
  const eligible = jobs.filter(compensable)
  const credits = eligible.reduce((sum, job) => sum + job.creditsCost, 0)
  const paid = eligible.filter((job) => job.creditPool === 'paid').reduce((sum, job) => sum + job.creditsCost, 0)
  const action = useAdminAction()
  const [results, setResults] = useState<BatchCompensateResult[] | null>(null)
  const confirm = () => action.run(() => run({ jobIds: eligible.map((job) => job.id) }), setResults)
  return (
    <Dialog open onOpenChange={(open) => !open && !action.pending && onClose(results !== null)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {results ? (
          <Results jobs={jobs} results={results} onDone={() => onClose(true)} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{COPY.title}</DialogTitle>
              <DialogDescription>{eligible.length > 0 ? COPY.body(eligible.length, credits, jobs.length - eligible.length) : COPY.nothing}</DialogDescription>
            </DialogHeader>
            {eligible.length > 0 ? <p className="text-sm text-muted-foreground">{COPY.pools(paid, credits - paid)}</p> : null}
            <RowList rows={planRows(jobs)} />
            {action.error ? <p className="text-sm text-destructive">{action.error}</p> : null}
            <DialogFooter>
              <Button variant="outline" disabled={action.pending} onClick={() => onClose(false)}>
                {SUPPORT_COPY.cancel}
              </Button>
              <Button disabled={action.pending || eligible.length === 0} onClick={confirm}>
                {COPY.confirm(eligible.length)}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Results({ jobs, results, onDone }: { jobs: AdminJob[]; results: BatchCompensateResult[]; onDone: () => void }) {
  const rows = resultRows(jobs, results)
  const applied = rows.filter((row) => row.outcome === 'applied')
  const credits = applied.reduce((sum, row) => sum + (row.credits ?? 0), 0)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{COPY.resultTitle}</DialogTitle>
        <DialogDescription>{COPY.resultLine(applied.length, credits, rows.length - applied.length)}</DialogDescription>
      </DialogHeader>
      <RowList rows={rows} />
      <DialogFooter>
        <Button onClick={onDone}>{COPY.done}</Button>
      </DialogFooter>
    </>
  )
}

const TONE: Record<BatchOutcome, string> = {
  will: 'text-foreground',
  applied: 'text-success',
  already: 'text-muted-foreground',
  skipped: 'text-muted-foreground',
  error: 'text-destructive',
  notRun: 'text-destructive',
}

function RowList({ rows }: { rows: BatchRow[] }) {
  return (
    <ul className="grid gap-1 text-sm" aria-label={COPY.listLabel}>
      {rows.map((row) => (
        <li key={row.jobId} className="flex flex-wrap gap-x-3">
          <span className="font-mono">{row.ref}</span>
          <span className={TONE[row.outcome]}>
            {COPY.outcome[row.outcome]}
            {row.credits && (row.outcome === 'applied' || row.outcome === 'will') ? ` +${row.credits}` : ''}
          </span>
          {row.reason ? <span className="text-muted-foreground">{row.reason}</span> : null}
        </li>
      ))}
    </ul>
  )
}
