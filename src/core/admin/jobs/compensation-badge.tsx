import { formatBeijing } from '../shell/format'
import { JOBS_COPY as COPY } from './copy'
import type { JobCompensation } from './compensation'

// 「已补偿」 on a job row (2047): how much went back to which pool, when and by whom, so a refresh
// still shows it without opening the ledger. Compensations made before the table name nobody.
export function CompensationBadge({ compensation }: { compensation: JobCompensation | null }) {
  if (!compensation) return null
  const who = compensation.admin ?? (compensation.adminId ? COPY.compensation.adminGone : COPY.compensation.adminUnknown)
  return (
    <div className="grid gap-0.5 text-xs">
      <span className="w-fit rounded-sm bg-success/15 px-1.5 py-0.5 font-medium whitespace-nowrap text-success">
        {COPY.compensation.badge(compensation.credits, COPY.pools[compensation.pool])}
      </span>
      <span className="whitespace-nowrap text-muted-foreground">{formatBeijing(compensation.at)}</span>
      <span className="max-w-40 truncate text-muted-foreground" title={who}>
        {who}
      </span>
    </div>
  )
}
