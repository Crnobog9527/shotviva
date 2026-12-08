import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '../../errors'

// The three hand-off steps against public.login_handoffs (2065, 2066), service-role client only.
// Every call takes the reference's hash (token.ts), never the reference.

type Rpc = Pick<SupabaseClient, 'rpc'>

const mintSchema = z.enum(['ok', 'not_eligible', 'rate_limited'])
export type MintStatus = z.infer<typeof mintSchema>

const peekSchema = z.array(z.object({ user_id: z.string(), phone: z.string(), consented: z.boolean() })).max(1)
export type HandoffAccount = { userId: string; phone: string; consented: boolean }

async function call(db: Rpc, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw new AppError('INTERNAL', `${fn} failed`, { cause: new Error(error.message) })
  return data
}

export async function mintHandoff(db: Rpc, userId: string, hash: string): Promise<MintStatus> {
  return mintSchema.parse(await call(db, 'login_handoff_mint', { p_user_id: userId, p_token_hash: hash }))
}

// The account behind a live reference; null when it is unknown, expired, spent or no longer eligible.
export async function peekHandoff(db: Rpc, hash: string): Promise<HandoffAccount | null> {
  const [row] = peekSchema.parse(await call(db, 'login_handoff_peek', { p_token_hash: hash }))
  return row ? { userId: row.user_id, phone: row.phone, consented: row.consented } : null
}

// Spends the reference for this account; false when it was not live or belongs to another one.
export async function consumeHandoff(db: Rpc, hash: string, userId: string): Promise<boolean> {
  return z.boolean().parse(await call(db, 'login_handoff_consume', { p_token_hash: hash, p_user_id: userId }))
}
