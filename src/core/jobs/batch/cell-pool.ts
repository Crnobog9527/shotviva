import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { readBalance } from '../../billing'
import { AppError } from '../../errors'
import { readBatchBalance } from '@/core/org/pool-choice'
import type { GenerationRequest } from '../generation-request'

// A web batch cell: reserved through reserve_batch_cell (settlement.ts), a preflighted batch or a
// several-photo run.
export const isBatchCell = (req: Pick<GenerationRequest, 'source' | 'batchId' | 'batchSize'>) =>
  req.source === 'web' && (Boolean(req.batchId) || (req.batchSize ?? 1) > 1)

// Every batch cell this code reserves carries inputs.pool_rule = POOL_RULE_2051: reserve_batch_cell
// then applies 2051's rule inside the reservation transaction (the guard below can be raced by a
// concurrent cell; the reservation cannot). Cells without it (pages from before 2051) keep 2042.
export const POOL_RULE_2051 = '2051'

// Batch cells never take personal free credits (Owner 2026-12-01, ARCHITECTURE §6.1 「批量」).
// Checked here first for a clear refusal before any routing or slot, and again atomically in SQL
// (pool_rule above). A later [contract] migration applies the rule to every cell.
// - No choice: 'paid', for everyone (the new web always sends one).
// - 'free' / 'promo': only an active org member, and only when the org's promotion share covers the
//   cell (with the workspace off, 2034 would otherwise fall back to the member's own free credits).
export async function withBatchCellPool(db: SupabaseClient, req: GenerationRequest): Promise<GenerationRequest> {
  if (!isBatchCell(req)) return req
  if (!req.poolChoice) return { ...req, poolChoice: 'paid' }
  if (req.poolChoice === 'paid') return req
  const spend = await readBatchBalance(db, req.userId, await readBalance(db, req.userId))
  if (!spend.member) throw new AppError('INVALID_INPUT', 'A batch is paid credits only')
  if (req.expectedCredits === undefined || spend.balance.free < req.expectedCredits) {
    throw new AppError('CREDITS_INSUFFICIENT', 'Promotion credits do not cover this cell')
  }
  return req
}
