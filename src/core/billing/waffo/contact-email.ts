import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { logger } from '../../logger'
import type { RpcClient } from '../rpc'

// 联系邮箱 (ARCHITECTURE §6.3, Owner 2026-12-08). Waffo's cashier asks every buyer for an email;
// payment webhooks carry it as data.buyerEmail. It is saved apart from the account (2060): never
// auth.users.email (a login identifier nobody verified), never marketing. It is shown to the admin
// and pre-fills the buyer's next checkout. Neither read nor write may stop a payment or a grant,
// and the address itself is never logged (nor is a database error, which could echo it).

const emailSchema = z.email().max(254)

// Absent, empty and unusable all give null; only the unusable one is worth a log line.
function readEmail(value: unknown): { email: string | null; unusable: boolean } {
  if (value === undefined || value === null || value === '') return { email: null, unusable: false }
  const parsed = emailSchema.safeParse(typeof value === 'string' ? value.trim() : value)
  return parsed.success ? { email: parsed.data, unusable: false } : { email: null, unusable: true }
}

type Capture = {
  eventId: string
  userId: string
  orderId: string
  // The signed event's data object, as received.
  data: unknown
  // When the payment was made (ISO); null lets the database use now.
  at: string | null
  // An automatic subscription renewal: fills an empty row only (2060).
  renewal: boolean
}

export async function recordBuyerContactEmail(db: RpcClient, input: Capture): Promise<void> {
  const { email, unusable } = readEmail((input.data as { buyerEmail?: unknown } | null)?.buyerEmail)
  if (unusable) logger.warn('waffo buyer email unusable; not saved', { event_id: input.eventId })
  if (!email) return
  try {
    const { error } = await db.rpc('record_buyer_contact_email', {
      p_user_id: input.userId,
      p_email: email,
      p_order_id: input.orderId,
      p_captured_at: input.at,
      p_renewal: input.renewal,
    })
    if (error) logger.warn('waffo buyer email not saved', { event_id: input.eventId, code: error.code })
  } catch {
    logger.warn('waffo buyer email not saved', { event_id: input.eventId })
  }
}

// What pre-fills Waffo's email field: the account's own email, else the saved contact email. The
// buyer can change it on Waffo's page. A failed read only means an empty field.
export async function buyerPrefillEmail(db: SupabaseClient, user: { id: string; email: string | null }): Promise<string | undefined> {
  const own = readEmail(user.email).email
  if (own) return own
  try {
    const { data, error } = await db.from('buyer_contact_emails').select('email').eq('user_id', user.id).maybeSingle()
    if (!error) return readEmail(data?.email).email ?? undefined
  } catch {
    // Same as a refused read.
  }
  logger.warn('waffo buyer email read failed; checkout continues without it')
  return undefined
}
