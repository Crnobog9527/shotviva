import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { readBalance } from '../../billing'
import { AppError, OrgPromoLimitError } from '../../errors'
import { readBatchBalance, type BatchBalance } from '@/core/org/pool-choice'
import type { GenerationRequest } from '../generation-request'

// A web batch cell: reserved through reserve_batch_cell (settlement.ts), a preflighted batch or a
// several-photo run.
export const isBatchCell = (req: Pick<GenerationRequest, 'source' | 'batchId' | 'batchSize'>) =>
  req.source === 'web' && (Boolean(req.batchId) || (req.batchSize ?? 1) > 1)

// Every batch cell this code reserves carries inputs.pool_rule = POOL_RULE_2051: reserve_batch_cell
// then applies 2051's rule inside the reservation transaction (the guard below can be raced by a
// concurrent cell; the reservation cannot). Cells without it (pages from before 2051) keep 2042.
export const POOL_RULE_2051 = '2051'
// The same rule for a cell whose pool came from an old page (oldPagePool): such a batch may mix
// pools as 2036 did, so reserve_batch_cell skips the one-pool check for it.
export const POOL_RULE_2051_OLD_PAGE = '2051-old'

// Batch cells never take personal free credits (Owner 2026-12-01, ARCHITECTURE §6.1 「批量」).
// Checked here first for a clear refusal before any routing or slot, and again atomically in SQL
// (pool_rule above). A later [contract] migration applies the rule to every cell.
// - No choice (only a page from before 2051; the new web always sends one): the pool that page
//   showed. A personal account: 'paid'. An active org member: 1996's tier rule, as its 2036 UI said,
//   1K from the promotion share and 2K / 4K from the paid share, so no cell is charged to a pool
//   the user did not see (control window review on #1046).
// - 'free' / 'promo': only an active org member, and only when the org's promotion share covers the
//   cell (with the workspace off, 2034 would otherwise fall back to the member's own free credits).
export async function withBatchCellPool(db: SupabaseClient, req: GenerationRequest): Promise<GenerationRequest> {
  if (!isBatchCell(req) || req.poolChoice === 'paid') return req
  const spend = await readBatchBalance(db, req.userId, await readBalance(db, req.userId))
  const pool = req.poolChoice ?? oldPagePool(spend.member, req.resolution)
  const old = req.poolChoice ? {} : { poolFromOldPage: true }
  if (pool === 'paid') return { ...req, ...old, poolChoice: 'paid' }
  if (!spend.member) throw new AppError('INVALID_INPUT', 'A batch is paid credits only')
  assertPromoCovers(spend, req.expectedCredits)
  return { ...req, ...old, poolChoice: pool }
}

// The member's promotion share must cover the cell; short only because of their monthly
// promotion cap (2056) is told apart, with how much of the cap is left.
function assertPromoCovers(spend: BatchBalance, expected: number | undefined) {
  if (expected !== undefined && spend.balance.free >= expected) return
  if (expected !== undefined && spend.cap && expected <= spend.cap.available) throw new OrgPromoLimitError(spend.cap.left)
  throw new AppError('CREDITS_INSUFFICIENT', 'Promotion credits do not cover this cell')
}

// The pool a page from before 2051 showed for a cell it sent without a choice (1996, 2036).
export const oldPagePool = (member: boolean, tier: GenerationRequest['resolution']): 'paid' | 'promo' =>
  member && (tier ?? '1k') === '1k' ? 'promo' : 'paid'
