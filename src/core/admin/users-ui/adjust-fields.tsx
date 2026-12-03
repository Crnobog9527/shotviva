'use client'

import { Input } from '@/core/ui/input'
import { Textarea } from '@/core/ui/textarea'

import { ADJUST_COPY } from './adjust-copy'
import { adjustSummary, showsRefundHint, type AdjustDraft, type PoolBalances } from './adjust-summary'
import { USERS_COPY } from './copy'

const COPY = USERS_COPY.actions

type Props = { draft: AdjustDraft; onChange: (next: AdjustDraft) => void; balances: readonly PoolBalances[] }

// The pool, amount and reason fields with the summary line, shared by the single-user and the
// batch 调整积分 dialogs. No pool is picked until the admin picks one.
export function AdjustFields({ draft, onChange, balances }: Props) {
  const summary = adjustSummary(draft, balances)
  return (
    <div className="grid gap-3 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          <span className="font-medium">{COPY.pool}</span>
          <select
            className="h-9 rounded-md border border-input bg-transparent px-3"
            value={draft.pool ?? ''}
            onChange={(e) => onChange({ ...draft, pool: e.target.value === 'paid' || e.target.value === 'free' ? e.target.value : null })}
          >
            <option value="" disabled>{ADJUST_COPY.poolPlaceholder}</option>
            <option value="paid">{USERS_COPY.pools.paid}</option>
            <option value="free">{USERS_COPY.pools.free}</option>
          </select>
        </label>
        <label className="grid gap-1">
          <span className="font-medium">{COPY.amount}</span>
          {/* inputMode text: a phone's numeric keypad has no minus sign. */}
          <Input type="number" step={1} inputMode="text" value={draft.amount} onChange={(e) => onChange({ ...draft, amount: e.target.value })} />
        </label>
      </div>
      <p role="status" className={summary.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'}>{summary.text}</p>
      {showsRefundHint(draft) ? <p className="text-[var(--caution)]">{ADJUST_COPY.paidRefundHint}</p> : null}
      <label className="grid gap-1">
        <span className="font-medium">{COPY.reason}</span>
        <Textarea rows={2} value={draft.reason} onChange={(e) => onChange({ ...draft, reason: e.target.value })} />
      </label>
    </div>
  )
}
