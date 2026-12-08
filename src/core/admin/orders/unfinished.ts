import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { callRpc } from '@/core/billing'

import { decodeCursor, PAGE_SIZE, toPage, type Page } from '../cursor'
import type { AdminUserIdentity } from '../user-identity'
import { identitiesFor } from './repository'

// 「发起支付未完成」 (/admin/orders/unfinished, Owner 2026-12-07): every checkout a person opened, from
// admin_checkout_attempts (2053), newest first. Who each person is comes from the shared identity
// read, like the payment list.

const rowSchema = z.object({
  token: z.uuid(),
  created_at: z.string(),
  user_id: z.uuid(),
  signed_up_at: z.string(),
  product_id: z.string(),
  unit_cents: z.number().int(),
  net_cents: z.number().int(),
  channel: z.enum(['stripe', 'waffo']),
  method: z.string(),
  form: z.string(),
  locale: z.string().nullable(),
  in_wechat: z.boolean().nullable(),
  session_id: z.string().nullable(),
  expires_at: z.string(),
  settled_at: z.string().nullable(),
  status: z.enum(['paid', 'open', 'expired']),
  later_paid: z.boolean(),
  images: z.number().int().nonnegative(),
})

type Row = z.infer<typeof rowSchema>

export type CheckoutAttemptStatus = Row['status']

export type AdminCheckoutAttempt = {
  token: string
  createdAt: string
  userId: string
  user: AdminUserIdentity
  productId: string
  // What the buyer was asked to pay, before tax (the provider adds tax on its page).
  netCents: number
  channel: Row['channel']
  method: string
  form: string
  locale: string | null
  inWechat: boolean
  sessionId: string | null
  status: CheckoutAttemptStatus
  laterPaid: boolean
  images: number
  // Whole minutes from sign-up to this checkout.
  minutesFromSignup: number
}

export function minutesBetween(from: string, to: string): number {
  return Math.max(0, Math.floor((Date.parse(to) - Date.parse(from)) / 60_000))
}

function toAttempt(row: Row, who: (id: string) => AdminUserIdentity): AdminCheckoutAttempt {
  return {
    token: row.token,
    createdAt: row.created_at,
    userId: row.user_id,
    user: who(row.user_id),
    productId: row.product_id,
    netCents: row.net_cents,
    channel: row.channel,
    method: row.method,
    form: row.form,
    locale: row.locale,
    inWechat: row.in_wechat === true,
    sessionId: row.session_id,
    status: row.status,
    laterPaid: row.later_paid,
    images: row.images,
    minutesFromSignup: minutesBetween(row.signed_up_at, row.created_at),
  }
}

// all = paid ones too; otherwise only the attempts that never settled (open or expired).
export async function listCheckoutAttempts(db: SupabaseClient, rawCursor: string | null, all: boolean): Promise<Page<AdminCheckoutAttempt>> {
  const cursor = decodeCursor(rawCursor)
  const rows = await callRpc(
    db,
    'admin_checkout_attempts',
    { p_unfinished: !all, p_before: cursor?.c ?? null, p_before_token: cursor?.i ?? null, p_limit: PAGE_SIZE + 1 },
    z.array(rowSchema),
  )
  const who = await identitiesFor(db, rows.slice(0, PAGE_SIZE).map((row) => row.user_id))
  return toPage(
    rows.map((row) => ({ ...row, id: row.token })),
    (row) => toAttempt(row, who),
  )
}
