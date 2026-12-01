// Two balances (ARCHITECTURE §6.1): 'free' (signup / promo gifts, makes free works: public,
// watermarked) and 'paid' (purchases and compensation, makes paid works: private by default,
// clean, commercial use). Each work records the pool it was charged from.
// No server-only import: job views and the workspace UI read these too.
export const CREDIT_POOLS = ['free', 'paid'] as const
export type CreditPool = (typeof CREDIT_POOLS)[number]

export type Balance = { paid: number; free: number }

// The output tier decides the pool (Owner 2026-11-23, migration 1996): 1K is paid ONLY from the
// free pool (a free work), 2K and 4K ONLY from the paid pool; never the other pool instead. For an
// active org member the same holds for the org's shares (promotion → 1K, paid → 2K/4K).
export const tierPool = (tier: string): CreditPool => (tier === '1k' ? 'free' : 'paid')

// Which pool a charge of `cost` at `tier` comes from, mirroring reserve_credits; null when that
// pool cannot cover it (the server refuses, it never charges the other pool).
export function chargePool(balance: Balance, cost: number, tier: string): CreditPool | null {
  const pool = tierPool(tier)
  return balance[pool] >= cost ? pool : null
}

// The user picks the pool at any tier (Owner 2026-11-29, ARCHITECTURE §6.1 「扣费规则」): every
// pool that can pay `cost` whole, paid first. Two → the generate dialog asks; one → that one is
// sent as the choice; none → the paywall. The pages that send no choice keep tierPool above (1996).
export function coveringPools(balance: Balance, cost: number): CreditPool[] {
  return CREDIT_POOLS_PAID_FIRST.filter((pool) => balance[pool] >= cost)
}
const CREDIT_POOLS_PAID_FIRST = ['paid', 'free'] as const satisfies readonly CreditPool[]

// Paid credits still to buy before a 2K / 4K job of `cost` is affordable. Purchases only fill the
// paid pool, so a 1K job (free credits only) is never made affordable by buying: 0.
export function creditsNeeded(balance: Balance, cost: number, tier: string): number {
  return tierPool(tier) === 'paid' && balance.paid < cost ? cost - balance.paid : 0
}

// Jobs the tier does not decide (1996 exemptions): 作品编辑 (the edit template, open to both pools)
// and poster photo extraction. Paid first, then free, never split: the 1897 _reserve_pool rule.
export function chargeAnyPool(balance: Balance, cost: number): CreditPool | null {
  if (balance.paid >= cost) return 'paid'
  if (balance.free >= cost) return 'free'
  return null
}

// The tier a fresh form starts on: 2K when paid credits cover it, else 1K when free credits cover
// it, else null (the caller keeps its own default). Only tiers the template offers count.
export function defaultTier<T extends string>(balance: Balance, costs: Partial<Record<T, number>>, tiers: readonly T[]): T | null {
  const fits = (tier: T) => {
    const cost = costs[tier]
    return tiers.includes(tier) && cost !== undefined && chargePool(balance, cost, tier) !== null
  }
  return (['2k', '1k'] as T[]).find(fits) ?? null
}

// The tier a form without a tier picker starts on (the home bar, the poster editor's first tier),
// on the pages that send a pool choice: defaultTier's pick when it has one, so the tier that moves
// revenue stays where the workspace puts it; else the first offered tier, 2K first, that some pool
// covers whole (a free-only account on a template that sells no 1K gets 2K on its free credits,
// 2042), else null (the caller keeps its own default and Generate shows the shortfall).
export function startTier<T extends string>(balance: Balance, costs: Partial<Record<T, number>>, tiers: readonly T[]): T | null {
  const covered = (tier: T) => {
    const cost = costs[tier]
    return tiers.includes(tier) && cost !== undefined && coveringPools(balance, cost).length > 0
  }
  return defaultTier(balance, costs, tiers) ?? (['2k', '1k', '4k'] as T[]).find(covered) ?? null
}

// 在职成员只用企业积分 (ARCHITECTURE §6.5): an active org member pays only with the org's shares.
// 'promo' is the free pool (a free work), 'paid' the paid pool.
export type PoolChoice = 'paid' | 'promo'
// For an active member: the org's paid and promotion shares they can spend, and the remembered
// choice (no longer picks the pool of an image job: the tier does, 1996).
export type PoolChoiceOffer = { paid: number; promo: number; last: PoolChoice }

// What a member may spend: the org's shares only, as a balance.
export const orgBalance = (offer: PoolChoiceOffer): Balance => ({ paid: offer.paid, free: offer.promo })
