import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { logger } from '@/core/logger'
import { checked } from './read'
import { decidePromo, voidPromo } from './promo-commands'
import { PROMO_COPY as P } from './promo-copy'
import { BATCH_COPY as B } from './promo-batch-copy'

// Batch confirm / void of grant sheets (ARCHITECTURE §6.5 渠道商推广积分). No second grant path:
// each sheet goes through the single-sheet command (decidePromo → admin_partner_promo_decide,
// voidPromo → admin_partner_promo_void), one after another. Those RPCs re-check the admin, lock the
// org then the sheet, and answer `already` for a repeat, so a double submit or two admins at once
// never grant or void a sheet twice. A sheet in the wrong state is skipped without a call.

export const BATCH_MAX = 100
const grantId = z.string().regex(/^[1-9]\d{0,17}$/)
const input = z.object({
  mode: z.enum(['confirm', 'void']),
  items: z.array(z.object({ grant_id: grantId, fingerprint: z.string().regex(/^[0-9a-f]{32}$/) })).min(1).max(BATCH_MAX),
  reason: z.string().trim().max(500).optional(),
})
export type BatchInput = z.input<typeof input>

export type BatchOutcome = 'done' | 'skipped' | 'failed'
export type BatchLine = { grant_id: string; label: string; outcome: BatchOutcome; message: string }
export type BatchResult = { ok: true; done: number; skipped: number; failed: number; lines: BatchLine[] } | { ok: false; message: string }

const current = z.object({
  id: z.coerce.string(), status: z.string(), period: z.string(), expires_at: z.string(), voided_at: z.string().nullable(),
  orgs: z.object({ name: z.string() }).nullable(),
})
type Current = z.infer<typeof current>

// Answers of the single-sheet commands that mean "nothing to do, nothing happened".
const SKIPPED = new Set<string>([P.answers.already, P.answers.alreadyVoided, P.answers.decided])
const DONE = new Set<string>([P.answers.granted, P.answers.rejected, P.answers.voided])

const form = (fields: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

// What this sheet would get from the batch, or why it is skipped (read before the call; the RPC
// re-checks under its lock).
function plan(mode: 'confirm' | 'void', row: Current, now: Date): 'confirm' | 'reject' | 'void' | string {
  if (row.voided_at) return B.skip.voided
  if (row.status === 'pending') {
    if (new Date(row.expires_at) <= now) return B.skip.expired
    return mode === 'confirm' ? 'confirm' : 'reject'
  }
  if (mode === 'void' && row.status === 'granted') return 'void'
  return B.skip.state(P.status[row.status] ?? row.status)
}

async function runOne(db: SupabaseClient, actor: string, step: 'confirm' | 'reject' | 'void', fingerprint: string, id: string, reason: string) {
  if (step === 'void') return voidPromo(db, actor, form({ grant_id: id, reason }))
  const fields: Record<string, string> = step === 'confirm' ? { grant_id: id, decision: 'confirm', fingerprint } : { grant_id: id, decision: 'reject', note: reason }
  return decidePromo(db, actor, form(fields))
}

async function line(db: SupabaseClient, actor: string, step: string, item: { grant_id: string; fingerprint: string }, reason: string, label: string): Promise<BatchLine> {
  if (step !== 'confirm' && step !== 'reject' && step !== 'void') return { grant_id: item.grant_id, label, outcome: 'skipped', message: step }
  try {
    const message = await runOne(db, actor, step, item.fingerprint, item.grant_id, reason)
    const outcome: BatchOutcome = DONE.has(message) ? 'done' : SKIPPED.has(message) ? 'skipped' : 'failed'
    return { grant_id: item.grant_id, label, outcome, message }
  } catch (error) {
    logger.warn('affiliate_admin.promo_batch_failed', { grant: item.grant_id, step, reason: error instanceof Error ? error.message : 'unknown' })
    return { grant_id: item.grant_id, label, outcome: 'failed', message: P.answers.failed }
  }
}

async function currentRows(db: SupabaseClient, ids: string[]): Promise<Map<string, Current>> {
  const found = z.array(current).parse(checked(
    await db.from('partner_promo_grants').select('id,status,period,expires_at,voided_at,orgs(name)').in('id', ids),
  ))
  return new Map(found.map((r) => [r.id, r]))
}

export async function batchPromo(db: SupabaseClient, actor: string, raw: unknown, now = new Date()): Promise<BatchResult> {
  const parsed = input.safeParse(raw)
  if (!parsed.success) return { ok: false, message: P.answers.invalid }
  const { mode, reason = '' } = parsed.data
  if (mode === 'void' && !reason) return { ok: false, message: B.reasonMissing }
  const items = [...new Map(parsed.data.items.map((i) => [i.grant_id, i])).values()]
  const rows = await currentRows(db, items.map((i) => i.grant_id))
  const lines: BatchLine[] = []
  for (const item of items) {
    const row = rows.get(item.grant_id)
    if (!row) lines.push({ grant_id: item.grant_id, label: item.grant_id, outcome: 'failed', message: P.answers.invalid })
    else lines.push(await line(db, actor, plan(mode, row, now), item, reason, B.label(row.orgs?.name ?? row.id, row.period)))
  }
  const count = (o: BatchOutcome) => lines.filter((l) => l.outcome === o).length
  return { ok: true, done: count('done'), skipped: count('skipped'), failed: count('failed'), lines }
}
