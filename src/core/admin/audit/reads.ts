import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'
import { parseRefCode } from '@/core/org/ref-code'

import { lookupUser } from '../users/lookup'
import { labelNeeds, toEntry, type AuditRow } from './entries'
import { actorClause, combineClauses, kindActions, objectClause, PLAIN_ID } from './filter-query'
import { beijingDayStart, type AuditFilters } from './filters'
import { readLabels } from './labels'
import type { AuditAdmin, AuditPage } from './types'

// 操作记录 (DESIGN §7.1 §6): admin_audit_log newest first, filtered from the address. A plain
// service-role read; the page calls requireAdmin() before anything here. Ordered by id (the
// identity follows insert time), which the primary key serves without a sort.

function ok<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new AppError('INTERNAL', `audit read failed: ${what}`, { cause: new Error(result.error.message) })
  return result.data
}

const rowSchema = z.object({ id: z.number(), action: z.string(), user_id: z.uuid(), target_id: z.string().nullable(), reason: z.string(), created_at: z.string() })
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => '\\' + c)

// What the 对象 box names: a person (admin_lookup: email, phone, user id, order number), orgs by
// SV number or name, templates by name, and the text itself as a plain id.
async function resolveObject(db: SupabaseClient, q: string): Promise<{ targets: string[]; users: string[] }> {
  const code = parseRefCode(q)
  const like = '%' + escapeLike(q) + '%'
  const [hit, orgs, templates] = await Promise.all([
    lookupUser(db, q),
    (code ? db.from('orgs').select('id').eq('ref_code', code) : db.from('orgs').select('id').ilike('name', like)).limit(20),
    db.from('templates').select('id').ilike('name', like).limit(20),
  ])
  const ids = (result: { data: unknown; error: { message: string } | null }, what: string) => z.array(z.object({ id: z.string() })).parse(ok(result, what)).map((row) => row.id)
  const users = hit && hit.kind !== 'jobs' ? [hit.userId] : []
  const targets = [...users, ...ids(orgs, 'orgs'), ...ids(templates, 'templates')]
  if (PLAIN_ID.test(q)) targets.push(q)
  return { targets, users }
}

async function listAdmins(db: SupabaseClient): Promise<AuditAdmin[]> {
  const rows = z.array(z.object({ id: z.uuid() })).parse(ok(await db.from('profiles').select('id').eq('role', 'admin').limit(50), 'admins'))
  const labels = await readLabels(db, { users: rows.map((row) => row.id), orgs: [], templates: [], series: [], seriesSlugs: [] })
  return rows.map((row) => ({ id: row.id, label: labels.users.get(row.id) ?? '（无邮箱的管理员）' })).sort((a, b) => a.label.localeCompare(b.label))
}

// PostgREST answers a page past the end with "range not satisfiable" (PGRST103).
const PAST_THE_END = 'PGRST103'

function filtered(db: SupabaseClient, filters: AuditFilters, clauses: readonly string[], head: boolean) {
  let query = db.from('admin_audit_log').select('id,action,user_id,target_id,reason,created_at', { count: 'exact', head })
  const actions = kindActions(filters.kind)
  if (actions) query = query.in('action', actions)
  if (filters.from) query = query.gte('created_at', beijingDayStart(filters.from))
  if (filters.to) query = query.lt('created_at', beijingDayStart(filters.to, 1))
  const or = combineClauses(clauses)
  return or ? query.or(or) : query
}

async function readRows(db: SupabaseClient, filters: AuditFilters, clauses: string[]): Promise<{ rows: AuditRow[]; total: number }> {
  const start = (filters.page - 1) * filters.size
  const result = await filtered(db, filters, clauses, false).order('id', { ascending: !filters.sort.descending }).range(start, start + filters.size - 1)
  // A page number past the end (an old link, rows filtered away): no rows, but the real total,
  // so the page can send the reader to the last page.
  if (result.error?.code === PAST_THE_END) {
    const counted = await filtered(db, filters, clauses, true)
    ok(counted, 'count')
    return { rows: [], total: counted.count ?? 0 }
  }
  return { rows: z.array(rowSchema).parse(ok(result, 'rows')), total: result.count ?? 0 }
}

export async function readAuditPage(db: SupabaseClient, filters: AuditFilters): Promise<AuditPage> {
  const clauses = filters.actor ? [actorClause(filters.actor)] : []
  const [admins, object] = await Promise.all([listAdmins(db), filters.q ? resolveObject(db, filters.q) : null])
  const objectFilter = object ? objectClause(object.targets, object.users) : null
  // A 对象 that names nothing matches no row; no need to ask the table.
  if (object && !objectFilter) return { entries: [], total: 0, admins, objectMissing: true }
  if (objectFilter) clauses.push(objectFilter)
  const { rows, total } = await readRows(db, filters, clauses)
  const labels = await readLabels(db, labelNeeds(rows))
  return { entries: rows.map((row) => toEntry(row, labels)), total, admins, objectMissing: false }
}
