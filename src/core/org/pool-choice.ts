import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { orgBalance, type Balance, type PoolChoiceOffer } from '@/core/billing/pools'
import { logger } from '@/core/logger'

import { readSeatPromo, type SeatPromo } from './promo-limit'

// 在职成员只用企业积分、出图时自选 (ARCHITECTURE §6.5, migration 1897): for an active member of an org,
// the org's paid and promotion shares they can spend (their own credits are frozen) and their last
// choice; null for everyone else (their own balance applies). Read with the service role:
// org_members has no client grant.
const seat = z.object({
  held_credits: z.number(),
  held_promo_credits: z.number(),
  orgs: z.object({ promo_expires_at: z.string().nullable() }),
})
const profile = z.object({ credits: z.number(), free_credits: z.number(), org_pool_choice: z.enum(['paid', 'promo']).nullable() })

// Mirrors _reserve_pool: an active member spends only the org's shares (paid, and promotion while
// the month is live); the picker shows when both are above 0. `room`: the shared promotion pool the
// seat may spend within its monthly cap (2056, org_seat_promo); without it (the read failed) only
// what the member holds of earlier hand-outs, as before.
export function offerOf(s: z.infer<typeof seat>, b: z.infer<typeof profile>, now: Date, room: SeatPromo | null = null): PoolChoiceOffer {
  const expires = s.orgs.promo_expires_at
  const live = expires !== null && Date.parse(expires) > now.getTime()
  const held = live ? Math.min(s.held_promo_credits, b.free_credits) : 0
  return { paid: Math.min(s.held_credits, b.credits), promo: room ? room.usable : held, last: b.org_pool_choice ?? 'paid' }
}

// A seat of an org whose workspace is off is not offered here (2034): it pays from the org's share
// or its own credits, so the pages use idleSeatBalance below and ask the pool like anyone else.
export async function readPoolChoiceOffer(db: SupabaseClient, user: string, now = new Date()): Promise<PoolChoiceOffer | null> {
  try {
    const [m, p, room] = await Promise.all([
      db.from('org_members').select('held_credits,held_promo_credits,orgs!inner(promo_expires_at)').eq('user_id', user).eq('status', 'active').eq('orgs.status', 'active').maybeSingle(),
      db.from('profiles').select('credits,free_credits,org_pool_choice').eq('id', user).maybeSingle(),
      readSeatPromo(db, user),
    ])
    if (m.error || p.error || !m.data || !p.data) return null
    return offerOf(seat.parse(m.data), profile.parse(p.data), now, room)
  } catch (error) {
    logger.warn('pool choice unavailable', { code: error instanceof Error ? error.name : 'UNKNOWN' })
    return null
  }
}

// A seat of an org whose workspace is off (2034, 总控 2026-11-29): per kind, what can pay a whole
// job: the org's share of that kind or the member's own credits of it, whichever is larger (the
// database uses the share when it covers the job, else the member's own). Not a seat of such an
// org: their balance as it is.
export function idleSeatBalanceOf(s: z.infer<typeof seat>, b: Balance, now: Date): Balance {
  const expires = s.orgs.promo_expires_at
  const live = expires !== null && Date.parse(expires) > now.getTime()
  const orgPaid = Math.min(s.held_credits, b.paid)
  const orgPromo = Math.min(s.held_promo_credits, b.free)
  return { paid: Math.max(orgPaid, b.paid - orgPaid), free: Math.max(live ? orgPromo : 0, b.free - orgPromo) }
}

export async function idleSeatBalance(admin: SupabaseClient, user: string, own: Balance, now = new Date()): Promise<Balance> {
  try {
    const { data, error } = await admin.from('org_members').select('held_credits,held_promo_credits,orgs!inner(promo_expires_at)')
      .eq('user_id', user).eq('status', 'active').neq('orgs.status', 'active').maybeSingle()
    if (error || !data) return own
    return idleSeatBalanceOf(seat.parse(data), own, now)
  } catch {
    return own
  }
}

// The balance a page shows and checks for the signed-in account: an active member's org shares
// (their own credits are frozen, §6.5), a seat of an org whose workspace is off per kind as above,
// otherwise their own balance. `admin` is the service-role client (org_members has no client grant).
export async function spendableBalance(admin: SupabaseClient, user: string, own: Balance): Promise<Balance> {
  const offer = await readPoolChoiceOffer(admin, user)
  return offer ? orgBalance(offer) : idleSeatBalance(admin, user, own)
}

// What a batch can spend, per pool (Owner 2026-12-01, migration 2051): a batch never takes personal
// free credits. Not a member of an org: their paid credits, nothing in the free pool. An active
// member: the org's paid share and this month's promotion share (workspace on), or with the
// workspace off (2034) the org's paid share or their own paid credits, whichever is larger, and
// the promotion share alone (never their own free credits). `member` lets the preflight refuse a
// promotion batch from anyone else.
const batchSeat = seat.extend({ orgs: seat.shape.orgs.extend({ status: z.string() }) })
// cap: set when the seat's monthly promotion cap (2056) is what limits its free pool: what is
// left of the cap, and what the pool alone would allow, so a refusal can say "N left this month".
export type BatchBalance = { balance: Balance; member: boolean; cap?: { left: number; available: number } | null }

export function batchBalanceOf(s: z.infer<typeof batchSeat> | null, own: Balance, now: Date, room: SeatPromo | null = null): BatchBalance {
  if (!s) return { balance: { paid: own.paid, free: 0 }, member: false }
  const expires = s.orgs.promo_expires_at
  const live = expires !== null && Date.parse(expires) > now.getTime()
  const orgPaid = Math.min(s.held_credits, own.paid)
  const active = s.orgs.status === 'active'
  // An active org shares its promotion pool (2056); with the workspace off only what was handed out.
  const shared = active && room
  const free = shared ? room.usable : live ? Math.min(s.held_promo_credits, own.free) : 0
  const paid = active ? orgPaid : Math.max(orgPaid, own.paid - orgPaid)
  const cap = shared && room.capLeft !== null ? { left: room.capLeft, available: room.available } : null
  return { balance: { paid, free }, member: true, cap }
}

// `admin`: the service-role client (org_members has no client grant). A failed read counts as no
// org: paid credits only (the database checks every cell anyway).
export async function readBatchBalance(admin: SupabaseClient, user: string, own: Balance, now = new Date()): Promise<BatchBalance> {
  try {
    const [{ data, error }, room] = await Promise.all([
      admin.from('org_members').select('held_credits,held_promo_credits,orgs!inner(status,promo_expires_at)').eq('user_id', user).eq('status', 'active').maybeSingle(),
      readSeatPromo(admin, user),
    ])
    if (error) logger.warn('batch balance unavailable', { code: error.code })
    return batchBalanceOf(error || !data ? null : batchSeat.parse(data), own, now, room)
  } catch {
    return batchBalanceOf(null, own, now)
  }
}
