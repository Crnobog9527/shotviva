import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'

import type { AuditEntry, AuditFilters } from '../audit'
import { labelNeeds, toEntry } from '../audit/entries'
import { readLabels } from '../audit/labels'
import { orgAuditClause } from './org-audit'

// This org's admin_audit_log rows, newest first, one page at a time, turned into entries by the
// 操作记录 page's own pieces (toEntry, readLabels). A service-role read; the org page calls
// requireAdmin() before anything here.

const rowSchema = z.object({ id: z.number(), action: z.string(), user_id: z.uuid(), target_id: z.string().nullable(), reason: z.string(), created_at: z.string() })

// PostgREST answers a page past the end with "range not satisfiable" (PGRST103).
const PAST_THE_END = 'PGRST103'

function fail(what: string, message: string): never {
  throw new AppError('INTERNAL', `org audit read failed: ${what}`, { cause: new Error(message) })
}

function query(db: SupabaseClient, orgId: string, head: boolean) {
  return db.from('admin_audit_log').select('id,action,user_id,target_id,reason,created_at', { count: 'exact', head }).or(orgAuditClause(orgId))
}

export async function readOrgAudit(db: SupabaseClient, orgId: string, filters: Pick<AuditFilters, 'page' | 'size'>): Promise<{ entries: AuditEntry[]; total: number }> {
  const start = (filters.page - 1) * filters.size
  const result = await query(db, orgId, false).order('id', { ascending: false }).range(start, start + filters.size - 1)
  if (result.error?.code === PAST_THE_END) {
    const counted = await query(db, orgId, true)
    if (counted.error) fail('count', counted.error.message)
    return { entries: [], total: counted.count ?? 0 }
  }
  if (result.error) fail('rows', result.error.message)
  const rows = z.array(rowSchema).parse(result.data)
  const labels = await readLabels(db, labelNeeds(rows))
  return { entries: rows.map((row) => toEntry(row, labels)), total: result.count ?? 0 }
}
