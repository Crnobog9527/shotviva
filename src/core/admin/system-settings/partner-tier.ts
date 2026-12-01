import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'
import { logger } from '@/core/logger'
import { readPartnerTier } from '@/core/partner'

// 伙伴接口出图档位 on /admin/features (2050): the one tier partner (Graylum) jobs are made and priced
// at. Each site keeps its own; no row means 1K. The partner routes read it on every call, so a
// save needs no cache to expire.

const tier = z.enum(['1k', '2k', '4k'])
export type PartnerTierState = { tier: z.infer<typeof tier>; updatedAt: string | null; updatedBy: string | null }

export async function loadPartnerTier(db: SupabaseClient): Promise<PartnerTierState> {
  const [current, row] = await Promise.all([
    readPartnerTier(db),
    db.from('system_settings').select('updated_at,updated_by').eq('key', 'partner_resolution').maybeSingle(),
  ])
  if (row.error) throw new AppError('INTERNAL', 'system_settings read failed', { cause: new Error(row.error.message) })
  const saved = row.data as { updated_at: string; updated_by: string | null } | null
  return { tier: current, updatedAt: saved?.updated_at ?? null, updatedBy: saved?.updated_by ? await emailOf(db, saved.updated_by) : null }
}

// Who saved it last, for the card only: a lookup failure leaves the name out.
async function emailOf(db: SupabaseClient, id: string): Promise<string | null> {
  const { data, error } = await db.auth.admin.getUserById(id)
  if (error) logger.warn('admin.partner_tier.actor_lookup_failed', { error })
  return data.user?.email ?? null
}

export const partnerTierInput = z.object({ tier, expected: tier })

export async function savePartnerTier(db: SupabaseClient, adminId: string, input: unknown): Promise<void> {
  const parsed = partnerTierInput.safeParse(input)
  if (!parsed.success) throw new AppError('INVALID_INPUT', '只能选 1K、2K 或 4K')
  const { error } = await db.rpc('admin_set_partner_resolution', { p_actor: adminId, p_resolution: parsed.data.tier, p_expected: parsed.data.expected })
  if (error?.message === 'PARTNER_TIER_CHANGED') throw new AppError('CONFLICT', '别人刚改过这个设置，请刷新页面再改')
  if (error?.message === 'NOT_ADMIN') throw new AppError('FORBIDDEN', '只有管理员能改')
  if (error) throw new AppError('INTERNAL', 'admin_set_partner_resolution failed', { cause: new Error(error.message) })
  logger.info('admin.partner_tier.saved', { adminId, from: parsed.data.expected, to: parsed.data.tier })
}
