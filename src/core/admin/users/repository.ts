import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { enrollmentRow } from '@/core/affiliate/enrollment'
import { AppError } from '@/core/errors'

import { parseReason } from '../audit/reason'
import { afterCursor, decodeCursor, PAGE_SIZE, toPage, type Page } from '../cursor'
import { loadUserIdentities } from '../user-identity'
import type { LedgerEntry, UserDetail } from './types'

// Reads for the user detail (T77: a dialog), service-role client only. Indexes: profiles primary
// key; credit_ledger_user_id_created_at_idx. The user's jobs are 出图记录's own read (jobs/repository).

const fail = (what: string, error: { message: string }): never => {
  throw new AppError('INTERNAL', `admin users ${what} failed`, { cause: new Error(error.message) })
}

const isUuid = (id: string) => z.uuid().safeParse(id).success

const role = z.enum(['user', 'admin']).catch('user')

const profileRow = z.object({
  id: z.uuid(),
  role,
  credits: z.number(),
  free_credits: z.number(),
  paid_until: z.string().nullable(),
  banned_at: z.string().nullable(),
  created_at: z.string(),
  signup_ip: z.string().nullable(),
  membership: enrollmentRow.nullable().optional(),
})

// Profile by primary key; the email and phone are read live from Auth, never copied (ARCHITECTURE §10).
export async function loadUser(db: SupabaseClient, id: string, affiliate = false): Promise<UserDetail | null> {
  if (!isUuid(id)) return null
  const fields = 'id, role, credits, free_credits, paid_until, banned_at, created_at, signup_ip'
    + (affiliate ? ',membership:affiliates!affiliates_user_id_fkey(slug,status,source:application->>source)' : '')
  const [profile, auth] = await Promise.all([
    db.from('profiles').select(fields).eq('id', id).maybeSingle(),
    db.auth.admin.getUserById(id),
  ])
  if (profile.error) fail('profile', profile.error)
  if (!profile.data) return null
  const row = profileRow.parse(profile.data)
  return {
    id: row.id,
    email: auth.data.user?.email || null,
    phone: auth.data.user?.phone || null,
    createdAt: row.created_at,
    role: row.role,
    credits: row.credits,
    freeCredits: row.free_credits,
    paidUntil: row.paid_until,
    bannedAt: row.banned_at,
    signupIp: row.signup_ip,
    membership: row.membership,
  }
}

const ledgerRow = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  created_at: z.string(),
  pool: z.enum(['free', 'paid']),
  kind: z.string(),
  delta: z.number(),
  balance_after: z.number(),
  reason: z.string(),
})

export async function ledgerPage(db: SupabaseClient, userId: string, cursor?: string | null): Promise<Page<LedgerEntry>> {
  if (!isUuid(userId)) return { items: [], nextCursor: null }
  let query = db
    .from('credit_ledger')
    .select('id, created_at, pool, kind, delta, balance_after, reason')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(PAGE_SIZE + 1)
  const after = decodeCursor(cursor)
  if (after) query = query.or(afterCursor(after))
  const { data, error } = await query
  if (error) fail('ledger', error)
  const rows = ledgerRow.array().parse(data)
  // An admin's adjustment or clawback ends its reason with 「· 操作人 <uuid>」 (admin_adjust,
  // admin_clawback_payment): that admin is shown as a person, read once for the page.
  const reasons = new Map(rows.map((row) => [row.id, parseReason(row.reason)]))
  const actors = await loadUserIdentities(db, [...reasons.values()].flatMap((parsed) => (parsed.actorId ? [parsed.actorId] : [])))
  return toPage(rows, (row) => {
    const parsed = reasons.get(row.id)
    return {
      id: row.id,
      createdAt: row.created_at,
      pool: row.pool,
      kind: row.kind,
      delta: row.delta,
      balanceAfter: row.balance_after,
      reason: parsed?.text ?? row.reason,
      actor: parsed?.actorId ? (actors.get(parsed.actorId) ?? null) : null,
    }
  })
}
