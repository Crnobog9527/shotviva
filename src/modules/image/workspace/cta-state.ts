import { chargePool, coveringPools, tierPool, type Balance, type CreditPool } from '@/core/billing/pools'

// The workspace's one primary (DESIGN §4.3, §8.2), decided in this order: no pool can cover the
// whole run → "Get credits · N needed" (neutral fill, opens the paywall); a single photo with too
// many already developing → wait; no photo yet / still uploading → disabled; else Generate.
// Since 2026-11-29 (ARCHITECTURE §6.1 「扣费规则」) either pool pays any tier, batches too: `pools`
// lists every pool that covers the whole run, paid first. Two → the generate dialog asks which
// (generate-choice.tsx); one → it is sent as the choice. 「去水印：用付费积分重新生成」 (paidOnly) only
// counts the paid pool: its whole point is a clean, paid photo.
export type CtaState =
  | { kind: 'generate'; cost: number; pools: CreditPool[]; count: number }
  | { kind: 'get-credits'; cost: number; needed: number; count: number }
  // Kept for the surfaces that still pick the pool by tier (1996); the workspace no longer sends it.
  | { kind: 'tier-pool'; reason: 'free-only' | 'paid-only'; cost: number; count: number }
  | { kind: 'wait'; limit: number }
  | { kind: 'need-photo' }
  | { kind: 'uploading' }
  | { kind: 'need-copy' }
  | { kind: 'no-options' }
  | { kind: 'need-size' }
  // The batch preflight is pricing and checking every photo (T107).
  | { kind: 'checking' }

export type CtaInput = {
  balance: Balance
  // Credits for one photo at the chosen resolution, and that resolution.
  cost: number
  tier: string
  running: number
  limit: number
  photo: 'none' | 'uploading' | 'ready'
  // A required template text field (headline, price) is still empty.
  copyMissing?: boolean
  // Photos this run will generate; 1 (or 0, nothing picked yet) is a single photo.
  count?: number
  // Only paid credits may pay (Remove watermark): free credits would make another marked photo.
  paidOnly?: boolean
  // A page that still sends no choice (the home bar): the server picks by tier (1996), so only
  // the tier's own pool counts, and 1K short of free credits says so instead of the paywall.
  byTier?: boolean
}

export function ctaState({ balance, cost, tier, running, limit, photo, copyMissing = false, count = 1, paidOnly = false, byTier = false }: CtaInput): CtaState {
  const photos = Math.max(1, count)
  const total = cost * photos
  const pools = coveringPools(balance, total).filter((pool) => (!paidOnly || pool === 'paid') && (!byTier || pool === tierPool(tier)))
  if (pools.length === 0 && byTier && tierPool(tier) === 'free') return { kind: 'tier-pool', reason: 'free-only', cost: total, count: photos }
  if (pools.length === 0) return { kind: 'get-credits', cost: total, needed: Math.max(0, total - balance.paid), count: photos }
  return readiness({ running, limit, photo, copyMissing }, photos) ?? { kind: 'generate', cost: total, pools, count: photos }
}

// What still stops an affordable run: the concurrency limit (a single photo only), the photo, the text.
function readiness({ running, limit, photo, copyMissing }: Pick<CtaInput, 'running' | 'limit' | 'photo'> & { copyMissing: boolean }, photos: number): CtaState | null {
  if (photos === 1 && running >= limit) return { kind: 'wait', limit }
  if (photo === 'none') return { kind: 'need-photo' }
  if (photo === 'uploading') return { kind: 'uploading' }
  if (copyMissing) return { kind: 'need-copy' }
  return null
}

// Whether a tier's credits read as affordable: some pool covers them (greyed when not, DESIGN §4.3).
export const canAfford = (balance: Balance, cost: number) => coveringPools(balance, cost).length > 0

// The tier's own pool only (1996): the poster editor still sends no choice, so its server rule applies.
export const canAffordAtTier = (balance: Balance, cost: number, tier: string) => chargePool(balance, cost, tier) !== null
