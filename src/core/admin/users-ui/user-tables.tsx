import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { CompensationBadge } from '../jobs/compensation-badge'
import { JobTogglesInline } from '../jobs/job-toggles'
import type { AdminJob } from '../jobs/job-row'
import { formatBeijing } from '../shell/format'
import { JobActions, type JobSupportActions } from '../support-ui'
import type { LedgerEntry } from '../users/types'
import { USERS_COPY as COPY } from './copy'
import { UserIdentityCell } from './identity-cell'

const JOB_COLUMNS = ['createdAt', 'ref', 'template', 'status', 'model', 'credits', 'compensation', 'actions'] as const
const LEDGER_COLUMNS = ['createdAt', 'pool', 'kind', 'delta', 'balance', 'reason'] as const

function Head({ columns }: { columns: readonly string[] }) {
  return (
    <TableHeader>
      <TableRow>
        {columns.map((label) => (
          <TableHead key={label}>{label}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  )
}

const supportJob = (job: AdminJob) => ({ ...job, compensated: job.compensation !== null })

// One row per job, toggles folded into a line under the template so rows stay one height.
function UserJobRow({ job, actions, highlight }: { job: AdminJob; actions: JobSupportActions; highlight?: string }) {
  return (
    <TableRow data-state={job.id === highlight ? 'selected' : undefined}>
      <TableCell className="font-mono text-xs whitespace-nowrap">{formatBeijing(job.createdAt)}</TableCell>
      <TableCell className="font-mono text-xs">{job.ref}</TableCell>
      <TableCell>
        <div className="max-w-64 truncate font-mono text-xs" title={job.templateId}>
          {job.templateId}
        </div>
        <JobTogglesInline toggles={job.toggles} />
      </TableCell>
      <TableCell className="text-xs">
        {COPY.jobStatus[job.status]}
        {job.deletedByUser ? <span className="ml-1 whitespace-nowrap text-muted-foreground">{COPY.jobDeletedByUser}</span> : null}
        {job.errorCode ? <div className="font-mono text-destructive">{job.errorCode}</div> : null}
      </TableCell>
      <TableCell className="text-xs">
        <div className="max-w-44 truncate font-mono" title={job.model}>
          {job.model}
        </div>
        <div className="font-mono text-muted-foreground uppercase">{job.resolution}</div>
      </TableCell>
      <TableCell className="font-mono text-xs whitespace-nowrap">
        {job.creditsCost} · {COPY.pools[job.creditPool]}
      </TableCell>
      <TableCell>
        <CompensationBadge compensation={job.compensation} />
      </TableCell>
      <TableCell>
        <JobActions job={supportJob(job)} actions={actions} />
      </TableCell>
    </TableRow>
  )
}

export function UserJobsTable({ jobs, actions, highlight }: { jobs: AdminJob[]; actions: JobSupportActions; highlight?: string }) {
  if (jobs.length === 0) return <p className="text-sm text-muted-foreground">{COPY.detail.noJobs}</p>
  return (
    <Table>
      <Head columns={JOB_COLUMNS.map((column) => COPY.jobColumns[column])} />
      <TableBody>
        {jobs.map((job) => (
          <UserJobRow key={job.id} job={job} actions={actions} highlight={highlight} />
        ))}
      </TableBody>
    </Table>
  )
}

export function LedgerTable({ entries }: { entries: LedgerEntry[] }) {
  if (entries.length === 0) return <p className="text-sm text-muted-foreground">{COPY.detail.noLedger}</p>
  return (
    <Table>
      <Head columns={LEDGER_COLUMNS.map((column) => COPY.ledgerColumns[column])} />
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={entry.id}>
            <TableCell className="font-mono text-xs whitespace-nowrap">{formatBeijing(entry.createdAt)}</TableCell>
            <TableCell>{COPY.pools[entry.pool]}</TableCell>
            <TableCell>{COPY.kinds[entry.kind] ?? entry.kind}</TableCell>
            <TableCell className={entry.delta > 0 ? 'font-mono text-success' : 'font-mono'}>
              {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
            </TableCell>
            <TableCell className="font-mono">{entry.balanceAfter}</TableCell>
            <TableCell className="max-w-72 min-w-40 text-xs whitespace-normal">
              <span className="line-clamp-2 break-words" title={entry.reason}>
                {entry.reason}
              </span>
              {entry.actor ? (
                <div className="mt-1 grid gap-0.5">
                  <span className="text-muted-foreground">{COPY.ledgerActor}</span>
                  <UserIdentityCell user={entry.actor} />
                </div>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
