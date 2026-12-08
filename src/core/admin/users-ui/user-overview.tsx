import type { ReactNode } from 'react'

import { Badge } from '@/core/ui/badge'
import { Button } from '@/core/ui/button'
import { Table, TableBody, TableCell, TableRow } from '@/core/ui/table'

import type { AdminJob } from '../jobs/job-row'
import { StatCard } from '../shell/admin-blocks'
import { formatBeijing } from '../shell/format'
import type { UserDetailData } from '../users/detail-types'
import { USER_TIERS } from '../users/list-types'
import { PaymentSummary } from './checkouts-block'
import { USERS_COPY } from './copy'
import { DETAIL_COPY } from './detail-copy'
import type { UserTab } from './dialog-url'
import { overviewFlags, type OverviewFlag } from './overview-flags'
import { AffiliateNote, LabelLine } from './user-identity'
import { LedgerTable } from './user-tables'

const COPY = DETAIL_COPY.overview
const RECENT = 5
const day = (iso: string | null) => formatBeijing(iso)?.slice(0, 10) ?? null

type Props = { data: UserDetailData; onTab: (tab: UserTab) => void }

// 概览: what the Owner checks before acting (Owner 2026-12-03: adjust credits, look at the jobs):
// both pools, the plan, what waits, the admin's note, the last few jobs and ledger rows.
export function UserOverview({ data, onTab }: Props) {
  const { user, extras } = data
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="grid grid-cols-2 gap-3 max-sm:[&_p.font-mono]:text-lg md:grid-cols-4">
        <StatCard title={USERS_COPY.detail.paid} value={String(user.credits)} />
        <StatCard title={USERS_COPY.detail.free} value={String(user.freeCredits)} />
        <MembershipCard tier={extras.subscription.tier} paidUntil={user.paidUntil} />
        <StatCard title={USERS_COPY.detail.registered} value={day(user.createdAt) ?? USERS_COPY.never} />
      </div>
      <Flags flags={overviewFlags(data)} onTab={onTab} />
      <PaymentSummary checkouts={extras.checkouts} onTab={onTab} />
      <NoteBlock userId={user.id} identity={extras.identity} />
      <Recent title={COPY.recentJobs(RECENT)} more={COPY.allJobs} onMore={() => onTab('jobs')}>
        <RecentJobs jobs={data.jobs.items.slice(0, RECENT)} />
      </Recent>
      <Recent title={COPY.recentLedger(RECENT)} more={COPY.allLedger} onMore={() => onTab('ledger')}>
        {data.ledgerPaged ? <p className="text-sm text-muted-foreground">{COPY.ledgerPaged}</p> : <LedgerTable entries={data.ledger.items.slice(0, RECENT)} />}
      </Recent>
    </div>
  )
}

// The plan and when it ends; 「免费」 for a lapsed or never-paid account, as the header badge.
function MembershipCard({ tier, paidUntil }: { tier: string | null; paidUntil: string | null }) {
  const known = USER_TIERS.find((name) => name === tier) ?? 'free'
  const until = day(paidUntil)
  return <StatCard title={COPY.membership} value={USERS_COPY.tiers[known] ?? known} hint={until ? COPY.until(until) : undefined} />
}

const flagText = (flag: OverviewFlag) => (flag.kind === 'blockedInvite' ? DETAIL_COPY.flags.blockedInvite : DETAIL_COPY.flags[flag.kind](flag.count))

function Flags({ flags, onTab }: { flags: OverviewFlag[]; onTab: (tab: UserTab) => void }) {
  if (flags.length === 0) return null
  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">{COPY.flags}</h3>
      <ul className="flex flex-wrap gap-2">
        {flags.map((flag) => (
          <li key={flag.kind}>
            <Button size="sm" variant="outline" className="border-[var(--caution-edge)] bg-[var(--caution-tint)] text-[var(--caution)] hover:bg-[var(--caution-tint)] hover:text-[var(--caution)]" onClick={() => onTab(flag.tab)}>
              {flagText(flag)} →
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// The admin's own note, edited here with the same editor as the list rows and order tables, and the
// affiliate admin's note.
export function NoteBlock({ userId, identity }: { userId: string; identity: UserDetailData['extras']['identity'] }) {
  return (
    <section className="grid gap-1 rounded-lg border border-border p-4 text-sm">
      <h3 className="font-semibold">{COPY.note}</h3>
      {identity === null ? (
        <p className="text-muted-foreground">{COPY.noteUnavailable}</p>
      ) : (
        <>
          <LabelLine userId={userId} label={identity.label} empty={COPY.noNote} />
          <AffiliateNote identity={identity} />
        </>
      )}
    </section>
  )
}

function Recent({ title, more, onMore, children }: { title: string; more: string; onMore: () => void; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        <button type="button" onClick={onMore} className="min-h-8 text-sm text-primary hover:underline">
          {more}
        </button>
      </div>
      {children}
    </section>
  )
}

// A short read-only list; viewing and compensating stay on 出图记录.
function RecentJobs({ jobs }: { jobs: AdminJob[] }) {
  if (jobs.length === 0) return <p className="text-sm text-muted-foreground">{USERS_COPY.detail.noJobs}</p>
  return (
    <Table>
      <TableBody>
        {jobs.map((job) => (
          <TableRow key={job.id}>
            <TableCell className="font-mono text-xs whitespace-nowrap">{formatBeijing(job.createdAt)}</TableCell>
            <TableCell className="max-w-56 truncate font-mono text-xs" title={job.templateId}>{job.templateId}</TableCell>
            <TableCell className="text-xs whitespace-nowrap">
              {job.status === 'failed' ? <Badge variant="destructive">{USERS_COPY.jobStatus.failed}</Badge> : USERS_COPY.jobStatus[job.status]}
            </TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">
              {job.creditsCost} · {USERS_COPY.pools[job.creditPool]}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
