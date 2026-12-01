import { orgBalance, startTier, type Balance, type PoolChoiceOffer } from '@/core/billing/pools'
import type { BatchLimits } from '@/core/billing/tier-limits'
import type { MembershipTier } from '@/core/config'

import type { CatalogueTemplate } from '../catalogue/catalogue-template'
import { ctaState, type CtaState } from '../workspace/cta-state'
import { closestResolution, type templateOptions } from '../workspace/output-choice'

// What the home generator knows about the visitor (from the server, ARCHITECTURE §13 item 2).
// null: signed out.
export type HomeViewer = {
  balance: Balance
  // TIER_LIMITS concurrency, and the jobs running when the page was rendered.
  concurrency: { limit: number; runningIds: string[] }
  // Saved template ids, newest first (T83), read with the visitor's own session.
  favoriteIds: string[]
  // What Create's dialog reads too, for the template panel (Owner 2026-11-25): effective_tier(),
  // effective_limits()' batch part and an org member's choice of org credits (§6.5). Optional, so
  // a page read that has none of them yet treats the visitor as Starter, not as an org member.
  tier?: MembershipTier | null
  batch?: BatchLimits | null
  poolChoice?: PoolChoiceOffer | null
}

export type HomePhotoStatus = 'none' | 'uploading' | 'ready' | 'error'

// The generator's one primary (DESIGN §6.9 item 9). Signed in it is the workspace's own rule
// (cta-state.ts): Get credits · N needed → wait → photo → Generate. Signed out it never
// charges: no photo asks for one, a photo opens the sign-up prompt.
export type HomeCta =
  | { kind: 'no-template' }
  | { kind: 'sign-up'; cost: number }
  | { kind: 'pick-photo'; cost: number }
  | { kind: 'needs-copy' }
  | CtaState

// What the visitor may spend: an active org member the org's shares only (§6.5), as the workspace.
export const viewerBalance = (viewer: HomeViewer): Balance => (viewer.poolChoice ? orgBalance(viewer.poolChoice) : viewer.balance)

type Input = {
  viewer: HomeViewer | null
  // Credits for one photo of the chosen template at `tier`; null when no template is live.
  cost: number | null
  tier: string
  photo: HomePhotoStatus
  photoOptional?: boolean
  running: number
  // The template asks for text (a headline, a price) the bar has no field for.
  needsCopy: boolean
}

export function homeCta({ viewer, cost, tier, photo: status, photoOptional, running, needsCopy }: Input): HomeCta {
  const photo = status === 'none' && photoOptional ? 'ready' : status
  if (cost === null) return { kind: 'no-template' }
  if (!viewer) return photo === 'none' || photo === 'error' ? { kind: 'pick-photo', cost } : { kind: 'sign-up', cost }
  if (needsCopy) return { kind: 'needs-copy' }
  // Either pool pays any tier (2042): `pools` lists the ones that cover the photo, and Generate
  // sends the one used as the choice, asking first when there are two (use-pool-ask.tsx).
  const state = ctaState({
    balance: viewerBalance(viewer),
    cost,
    tier,
    running,
    limit: viewer.concurrency.limit,
    photo: photo === 'error' ? 'none' : photo,
  })
  return state.kind === 'need-photo' ? { kind: 'pick-photo', cost } : state
}

// The generate dialog's footer state for what the bar shows: the home bar's own kinds stand for
// the workspace's holds (a photo still to pick, text the bar has no field for, no template).
export function sheetState(cta: HomeCta): CtaState {
  if (cta.kind === 'sign-up' || cta.kind === 'pick-photo') return { kind: 'need-photo' }
  if (cta.kind === 'needs-copy') return { kind: 'need-copy' }
  if (cta.kind === 'no-template') return { kind: 'no-options' }
  return cta
}

// The tier the home bar makes (it has no picker). Signed in: the workspace's first tier (2K when
// paid credits cover it, else 1K when free credits do), else the first tier, 2K first, that either
// pool covers (2042: a new account's free credits pay a template that sells no 1K), else 2K so
// the shortfall opens the paywall. Signed out: 1K, or the nearest tier the template sells.
export function homeTier(template: Pick<CatalogueTemplate, 'creditsCost'> | null, options: ReturnType<typeof templateOptions>, balance: Balance | null) {
  const picked = balance && template ? startTier(balance, template.creditsCost, options.resolutions) : null
  return closestResolution(picked ?? (balance ? '2k' : '1k'), options)
}
