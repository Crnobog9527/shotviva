'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'

import { useAdminAction } from '../shell/use-admin-action'
import type { BatchCompensateResult } from '../support/batch-compensate'
import { SUPPORT_COPY } from '../support-ui/copy'
import type { ActionValue } from '../templates/types'
import { BOARD_COPY } from './board-copy'
import { compensable } from './job-cells'
import type { AdminJob } from './job-row'

const COPY = BOARD_COPY.batch

export type BatchCompensate = (input: { jobIds: string[] }) => Promise<ActionValue<BatchCompensateResult[]>>

type Props = { jobs: AdminJob[]; run: BatchCompensate; onClose: (changed: boolean) => void }

// The confirmation counts what the list shows; the server decides again job by job, and the
// result lists every job's outcome (paid, already paid, skipped and why).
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
  const refs = new Map(jobs.map((job) => [job.id, job.ref]))
  const applied = results.filter((result) => result.outcome === 'applied')
  const credits = applied.reduce((sum, result) => sum + (result.credits ?? 0), 0)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{COPY.resultTitle}</DialogTitle>
        <DialogDescription>{COPY.resultLine(applied.length, credits, results.length - applied.length)}</DialogDescription>
      </DialogHeader>
      <ul className="grid gap-1 text-sm">
        {results.map((result) => (
          <li key={result.jobId} className="flex flex-wrap gap-x-3">
            <span className="font-mono">{refs.get(result.jobId) ?? result.jobId.slice(0, 8)}</span>
            <span className={result.outcome === 'applied' ? 'text-success' : result.outcome === 'error' ? 'text-destructive' : 'text-muted-foreground'}>
              {COPY.outcome[result.outcome]}
              {result.credits && result.outcome === 'applied' ? ` +${result.credits}` : ''}
            </span>
            {result.message ? <span className="text-muted-foreground">{result.message}</span> : null}
          </li>
        ))}
      </ul>
      <DialogFooter>
        <Button onClick={onDone}>{COPY.done}</Button>
      </DialogFooter>
    </>
  )
}
