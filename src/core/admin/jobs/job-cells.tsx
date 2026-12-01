import { Badge } from '@/core/ui/badge'

import { JOBS_COPY as COPY } from './copy'
import { jobCostCell, type UnitCost } from './cost'
import { usdFine } from './cost-format'
import type { AdminJob } from './job-row'

// Cells shared by the jobs table, the phone cards and the detail drawer.

export function CostCell({ job, unitCost }: { job: AdminJob; unitCost: UnitCost }) {
  if (job.receiptDetail) return <span className="text-xs">{job.receiptDetail}</span>
  const cell = jobCostCell(job, unitCost)
  if (cell.kind === 'real') return <span className="font-mono text-xs">{usdFine.format(cell.usd)}</span>
  if (cell.kind === 'uncosted') {
    return (
      <span className="text-xs text-destructive" title={COPY.cost.uncostedHint}>
        {COPY.cost.uncosted}
      </span>
    )
  }
  if (cell.kind === 'estimate') {
    return (
      <span className="font-mono text-xs text-muted-foreground" title={COPY.cost.estimateHint}>
        {COPY.cost.estimate(usdFine.format(cell.usd))}
      </span>
    )
  }
  return <span className="text-xs text-muted-foreground">—</span>
}

const statusVariant = { running: 'secondary', succeeded: 'default', failed: 'destructive' } as const

// The status, with why it failed and whether the user deleted the work, under it.
export function StatusBlock({ job }: { job: AdminJob }) {
  return (
    <div className="grid min-w-0 justify-items-start gap-1">
      <Badge variant={statusVariant[job.status]}>{COPY.status[job.status]}</Badge>
      {job.errorCode ? <span className="block max-w-28 truncate font-mono text-xs text-destructive" title={job.errorCode}>{job.errorCode}</span> : null}
      {job.deletedByUser ? <span className="text-xs text-muted-foreground">{COPY.deletedByUser}</span> : null}
    </div>
  )
}

export const seconds = (ms: number | null) => (ms === null ? '' : `${(ms / 1000).toFixed(1)}s`)

// A job can be compensated by the batch: succeeded, not yet compensated, not paid by an org.
export const compensable = (job: AdminJob) => job.status === 'succeeded' && job.compensation === null && !job.orgPaid

export const supportJob = (job: AdminJob) => ({ ...job, compensated: job.compensation !== null })
