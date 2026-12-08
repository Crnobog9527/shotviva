import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { logger } from '@/core/logger'

import { callRpc, type RpcClient } from '../billing/rpc'

// 推广积分共享池 + 成员每月用量上限 (ARCHITECTURE §6.5, migrations 2055–2057, the Owner 2026-12-08):
// every active member spends straight from the org's promotion pool; the owner may cap what one
// member spends of it in a promotion month (null: no cap). `owner` / `caller` is the signed-in
// account from the server session; requestId is the idempotency key of the whole action.

const uuid = z.uuid()
const requestId = z.string().trim().min(1).max(150).refine((id) => !/^(org_(topup|return|promo_)|partner_promo)/.test(id))
const members = z.array(uuid).min(1).max(200)
// A cap: a whole number of credits, or null for no cap.
export const promoLimitValue = z.number().int().min(0).max(1_000_000_000).nullable()
export const setPromoLimitSchema = z.object({ members, limit: z.union([promoLimitValue, z.literal('default')]) })
export const defaultPromoLimitSchema = z.object({ limit: promoLimitValue })

const applied = z.object({ applied: z.boolean(), members: z.number().int() })
const savedDefault = z.object({ applied: z.boolean(), default_promo_limit: z.number().int().nullable() })

// A cap for the chosen members: a number, null (no cap) or 'default' (follow the org default).
export async function setOrgPromoLimit(client: RpcClient, owner: string, input: z.input<typeof setPromoLimitSchema>, id: string) {
  return callRpc(client, 'org_set_promo_limit', { p_owner: uuid.parse(owner), p_input: setPromoLimitSchema.parse(input), p_request_id: requestId.parse(id) }, applied)
}

// The cap of every member without a personal one (later joiners too).
export async function setOrgDefaultPromoLimit(client: RpcClient, owner: string, input: z.input<typeof defaultPromoLimitSchema>, id: string) {
  return callRpc(client, 'org_set_default_promo_limit', { p_owner: uuid.parse(owner), p_input: defaultPromoLimitSchema.parse(input), p_request_id: requestId.parse(id) }, savedDefault)
}

const num = z.coerce.number()
const usageRows = z.array(z.object({ member_user_id: uuid, promo_limit: z.number().int().nullable(), is_custom: z.boolean(), used: num }))

export type MemberPromoUsage = { userId: string; limit: number | null; custom: boolean; used: number }

// Each member's cap in force and what they spent of the promotion pool this promotion month: the
// owner gets every member, a member only themself.
export async function readMemberPromoUsage(client: RpcClient, caller: string, orgId: string): Promise<MemberPromoUsage[]> {
  const rows = await callRpc(client, 'org_member_promo_usage', { p_caller: uuid.parse(caller), p_org_id: uuid.parse(orgId) }, usageRows)
  return rows.map((r) => ({ userId: r.member_user_id, limit: r.promo_limit, custom: r.is_custom, used: r.used }))
}

const seatRows = z.array(z.object({ usable: num, available: num, promo_limit: z.number().int().nullable(), cap_left: num.nullable(), used: num }))

// What a seat of an active org can spend of the promotion pool now: usable (within the cap),
// available (pool + what it still holds, before the cap), its cap and what is left of it.
export type SeatPromo = { usable: number; available: number; limit: number | null; capLeft: number | null; used: number }

// null: not a seat of an active org, or the read failed (callers then fall back to the held share;
// the database checks every reservation anyway). `db`: the service-role client.
export async function readSeatPromo(db: SupabaseClient, user: string): Promise<SeatPromo | null> {
  try {
    const rows = await callRpc(db, 'org_seat_promo', { p_user: uuid.parse(user) }, seatRows)
    const r = rows[0]
    return r ? { usable: r.usable, available: r.available, limit: r.promo_limit, capLeft: r.cap_left, used: r.used } : null
  } catch (error) {
    logger.warn('org seat promotion room unavailable', { code: error instanceof Error ? error.name : 'UNKNOWN' })
    return null
  }
}
