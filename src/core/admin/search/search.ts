import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { findJobIdsByRef } from '@/core/jobs'
import { jobRef, normalizeJobRef } from '@/core/jobs/ref'
import { logger } from '@/core/logger'
import { parseRefCode } from '@/core/org/ref-code'

import { lookupUser, type LookupHit } from '../users/lookup'
import { withUser } from '../users-ui/dialog-url'
import { groupHits, PER_KIND, type SearchGroup, type SearchHit } from './results'

// The top bar's search (DESIGN §7.1 §1): one query, every place an admin looks things up.
// People and orders go through the users page's own reads (admin_lookup for a unique id, email
// or order number; admin_list_users for an email or phone fragment). Orgs and templates use a
// 5-row name match instead of the full list reads (listOrgs counts members and fetches every
// owner; the template list loads the whole catalogue): same filter, no extra work per keystroke.
// The query text is never logged.

const ORDER_KINDS = new Set(['checkout', 'invoice', 'charge', 'subscription', 'waffo'])
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => '\\' + c)
const listRow = z.object({ id: z.uuid(), email: z.string().nullable(), phone: z.string().nullable() })
const idName = z.array(z.object({ id: z.string(), name: z.string() }))
const orgRow = z.array(z.object({ id: z.uuid(), name: z.string(), ref_code: z.string() }))

const userHit = (id: string, label: string, hint: string | null = null): SearchHit => ({ kind: 'user', key: id, label, hint, href: withUser('/admin/users', id), userId: id })

async function accountLabel(db: SupabaseClient, id: string): Promise<string> {
  const { data } = await db.auth.admin.getUserById(id)
  return data.user?.email || data.user?.phone || '已删除的账号'
}

async function lookupHits(db: SupabaseClient, q: string): Promise<SearchHit[]> {
  const hit: LookupHit | null = await lookupUser(db, q)
  if (!hit) return []
  if (hit.kind === 'jobs') return [{ kind: 'job', key: hit.ref, label: `出图编号 ${hit.ref}`, hint: '多条', href: `/admin/jobs?ref=${encodeURIComponent(hit.ref)}`, userId: null }]
  const account = await accountLabel(db, hit.userId)
  if (hit.kind === 'job' && hit.jobId) {
    const ref = jobRef(hit.jobId)
    return [{ kind: 'job', key: hit.jobId, label: `作品 ${ref}`, hint: account, href: `/admin/jobs?ref=${ref}`, userId: null }]
  }
  // An order or payment id: the payer's dialog, where the payment is listed.
  if (ORDER_KINDS.has(hit.kind)) return [{ kind: 'order', key: q, label: `订单 ${q}`, hint: account, href: withUser('/admin/users', hit.userId), userId: hit.userId }]
  return [userHit(hit.userId, account)]
}

async function userListHits(db: SupabaseClient, q: string): Promise<SearchHit[]> {
  const { data, error } = await db.rpc('admin_list_users', { p_query: q, p_tier: null, p_provider: null, p_status: null, p_from: null, p_to: null, p_sort: 'created', p_page: 1 })
  if (error) throw new Error(error.message)
  const rows = z.object({ rows: z.array(listRow) }).parse(data).rows.slice(0, PER_KIND)
  return rows.map((row) => userHit(row.id, row.email || row.phone || '已删除的账号', row.email && row.phone ? row.phone : null))
}

async function orgHits(db: SupabaseClient, q: string): Promise<SearchHit[]> {
  const code = parseRefCode(q)
  const base = db.from('orgs').select('id,name,ref_code')
  const { data, error } = await (code ? base.eq('ref_code', code) : base.ilike('name', `%${escapeLike(q)}%`)).order('created_at', { ascending: false }).limit(PER_KIND)
  if (error) throw new Error(error.message)
  return orgRow.parse(data).map((org) => ({ kind: 'org', key: org.id, label: org.name, hint: org.ref_code, href: `/admin/orgs/${org.id}`, userId: null }))
}

async function jobHits(db: SupabaseClient, q: string): Promise<SearchHit[]> {
  const ref = normalizeJobRef(q)
  if (!ref) return []
  const jobs = await findJobIdsByRef(db, ref, PER_KIND)
  const refs = jobs.map((job) => job.id)
  return jobs.map((job) => {
    const own = jobRef(job.id, refs)
    return { kind: 'job', key: job.id, label: `作品 ${own}`, hint: null, href: `/admin/jobs?ref=${own}`, userId: null }
  })
}

async function templateHits(db: SupabaseClient, q: string): Promise<SearchHit[]> {
  const byName = db.from('templates').select('id,name').ilike('name', `%${escapeLike(q)}%`).limit(PER_KIND)
  const byId = /^[a-z0-9-]+$/i.test(q) ? db.from('templates').select('id,name').ilike('id', `%${escapeLike(q.toLowerCase())}%`).limit(PER_KIND) : null
  const results = await Promise.all([byName, byId ?? Promise.resolve({ data: [], error: null })])
  const rows = results.flatMap((result) => {
    if (result.error) throw new Error(result.error.message)
    return idName.parse(result.data)
  })
  return rows.map((row) => ({ kind: 'template', key: row.id, label: row.name, hint: row.id, href: `/admin/templates?edit=${encodeURIComponent(row.id)}`, userId: null }))
}

const SOURCES = { lookup: lookupHits, users: userListHits, orgs: orgHits, jobs: jobHits, templates: templateHits }

/** Every source side by side; one that fails only drops its own hits (logged without the query). */
export async function searchAdmin(db: SupabaseClient, q: string): Promise<SearchGroup[]> {
  const names = Object.keys(SOURCES) as (keyof typeof SOURCES)[]
  const settled = await Promise.allSettled(names.map((name) => SOURCES[name](db, q)))
  const hits = settled.flatMap((result, i) => {
    if (result.status === 'fulfilled') return result.value
    logger.warn('admin.search.source_failed', { source: names[i] })
    return []
  })
  return groupHits(hits)
}
