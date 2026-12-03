// What a credit adjustment will do, in one line, the same in the single-user dialog and the batch
// one (DESIGN §7.1.4: 改前 → 改后). Interface only: the server keeps its own limit, reason check
// and "no pool below zero" refusal (admin_adjust_credits, admin_batch_adjust_credits 0621).

export type Pool = 'free' | 'paid'
export type PoolBalances = { free: number; paid: number }
export type AdjustDraft = { pool: Pool | null; amount: string; reason: string }

import { ADJUST_COPY as COPY, MAX_ADJUST } from './adjust-copy'

export { MAX_ADJUST }

export type AdjustSummary = { text: string; tone: 'muted' | 'error'; ready: boolean }

// A whole, non-zero amount within the limit, else null.
export function parseAmount(text: string): number | null {
  if (text.trim() === '') return null
  const value = Number(text)
  return Number.isInteger(value) && value !== 0 && Math.abs(value) <= MAX_ADJUST ? value : null
}

const range = (values: number[]) => {
  const low = Math.min(...values)
  const high = Math.max(...values)
  return low === high ? String(low) : `${low}–${high}`
}

// balances: one entry per affected user, as the dialog last read them.
export function adjustSummary(draft: AdjustDraft, balances: readonly PoolBalances[]): AdjustSummary {
  const { pool } = draft
  if (!pool) return { text: COPY.pickPool, tone: 'muted', ready: false }
  const amount = parseAmount(draft.amount)
  if (amount === null) return { text: COPY.amountHint, tone: draft.amount.trim() ? 'error' : 'muted', ready: false }
  const change = describeChange(pool, amount, balances)
  if (change.below) return { text: change.text, tone: 'error', ready: false }
  if (!draft.reason.trim()) return { text: `${change.text}${COPY.reasonMissing}`, tone: 'muted', ready: false }
  return { text: change.text, tone: 'muted', ready: true }
}

// 改前 → 改后 for one user, a range for several; or who would drop below zero.
function describeChange(pool: Pool, amount: number, balances: readonly PoolBalances[]): { text: string; below: boolean } {
  const name = COPY.pools[pool]
  const before = balances.map((balance) => balance[pool])
  const after = before.map((value) => value + amount)
  const below = after.filter((value) => value < 0).length
  const one = balances.length === 1
  if (below > 0) return { text: one ? COPY.belowOne(name, before[0] ?? 0, amount) : COPY.belowMany(name, below, amount), below: true }
  return { text: one ? COPY.one(name, amount, before[0] ?? 0, after[0] ?? 0) : COPY.many(balances.length, name, amount, range(before), range(after)), below: false }
}

// Taking paid credits back by hand: point at the order's clawback instead (text only, no rule).
export function showsRefundHint(draft: AdjustDraft): boolean {
  const amount = parseAmount(draft.amount)
  return draft.pool === 'paid' && amount !== null && amount < 0
}
