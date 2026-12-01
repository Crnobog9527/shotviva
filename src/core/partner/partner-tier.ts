import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '../errors'
import type { Resolution } from '../templates'

// The tier partner (Graylum) jobs are made and priced at: an admin setting (/admin/features,
// migration 2050), '1k' until an admin saves another. Read from the database on every partner
// call, never cached, so a change applies to the next request (Owner 2026-12-01). A template
// that does not sell it is unavailable to the partner: no fallback to another tier.
const tier = z.enum(['1k', '2k', '4k'])

export async function readPartnerTier(db: SupabaseClient): Promise<Resolution> {
  const { data, error } = await db.rpc('partner_resolution')
  if (error) throw new AppError('INTERNAL', 'partner_resolution read failed', { cause: new Error(error.message) })
  const parsed = tier.safeParse(data)
  if (!parsed.success) throw new AppError('INTERNAL', 'partner_resolution returned an unknown tier')
  return parsed.data
}
