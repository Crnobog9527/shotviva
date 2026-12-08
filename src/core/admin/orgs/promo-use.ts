import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

// The promotion month members spend in (2056): the live grant's month, else the current UTC month.
export function promoPeriod(expiresAt: string | null, now: Date): string {
  const live = expiresAt !== null && Date.parse(expiresAt) > now.getTime()
  return new Date(live ? Date.parse(expiresAt) - 1000 : now.getTime()).toISOString().slice(0, 7)
}

// What each member spent of the shared promotion pool in that month (org_promo_draws, drawn minus
// restored). A failed read must not take the page down: null, and the column shows a dash.
export async function readPromoUse(db: SupabaseClient, orgId: string, period: string): Promise<Map<string, number> | null> {
  const { data, error } = await db.from('org_promo_draws').select('user_id,drawn,restored').eq('org_id', orgId).eq('period', period).limit(10000)
  if (error) return null
  const rows = z.array(z.object({ user_id: z.uuid(), drawn: z.coerce.number(), restored: z.coerce.number() })).safeParse(data)
  if (!rows.success) return null
  const used = new Map<string, number>()
  for (const r of rows.data) used.set(r.user_id, (used.get(r.user_id) ?? 0) + r.drawn - r.restored)
  return used
}
