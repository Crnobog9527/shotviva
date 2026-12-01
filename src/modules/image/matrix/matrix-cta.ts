import type { Balance } from '@/core/billing/pools'

import { paidTotal, type PaidCell } from './cell-choices'
import type { MatrixBlock } from './matrix-state'

export type MatrixCta =
  | { kind: 'blocked'; block: MatrixBlock }
  | { kind: 'checking' }
  | { kind: 'get-credits'; total: number; needed: number; count: number }
  | { kind: 'generate'; total: number; count: number }

// A batch is paid credits only, at every tier (Owner 2026-12-01, 2051): the paid pool must cover
// the kept cells, else Get credits (buying fills the paid pool) with what is missing.
export function matrixCta(block: MatrixBlock | null, cells: readonly PaidCell[], count: number, balance: Balance, checking: boolean): MatrixCta {
  if (checking) return { kind: 'checking' }
  if (block && block !== 'uploading' && block !== 'copy') return { kind: 'blocked', block }
  const total = paidTotal(cells)
  if (count > 0 && total > balance.paid) return { kind: 'get-credits', total, needed: total - balance.paid, count }
  if (block) return { kind: 'blocked', block }
  return { kind: 'generate', total, count }
}
