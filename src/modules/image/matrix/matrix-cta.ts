import { coveringPools, type Balance, type CreditPool } from '@/core/billing/pools'

import { paidTotal, type PaidCell } from './cell-choices'
import type { MatrixBlock } from './matrix-state'

export type MatrixCta =
  | { kind: 'blocked'; block: MatrixBlock }
  | { kind: 'checking' }
  | { kind: 'get-credits'; total: number; needed: number; count: number }
  | { kind: 'generate'; total: number; count: number; pools: CreditPool[] }

// One pool pays the whole batch (2042), at every tier (Owner 2026-12-01, 2051). `balance` is the
// batch balance (readBatchBalance): paid credits, and for an org member the org's promotion share
// as the free pool; personal free credits are never in it. `pools`: every pool that covers the
// kept cells, paid first (two: Generate asks once). None: Get credits for the paid shortfall.
export function matrixCta(block: MatrixBlock | null, cells: readonly PaidCell[], count: number, balance: Balance, checking: boolean): MatrixCta {
  if (checking) return { kind: 'checking' }
  if (block && block !== 'uploading' && block !== 'copy') return { kind: 'blocked', block }
  const total = paidTotal(cells)
  const pools = coveringPools(balance, total)
  if (count > 0 && pools.length === 0) return { kind: 'get-credits', total, needed: total - balance.paid, count }
  if (block) return { kind: 'blocked', block }
  return { kind: 'generate', total, count, pools }
}
