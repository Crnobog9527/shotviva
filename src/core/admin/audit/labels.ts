import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'

// Labels for the ids on one page of 操作记录: one read per kind for the whole page (people from
// Auth, read live and never copied; orgs, templates and series from their tables).

export type Labels = { users: Map<string, string>; orgs: Map<string, string>; templates: Map<string, string>; series: Map<string, string> }

function ok<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new AppError('INTERNAL', `audit label read failed: ${what}`, { cause: new Error(result.error.message) })
  return result.data
}

// Auth has no "these ids" read, so the page's distinct people are fetched side by side (a page of
// 30 rows names a few dozen at most). A deleted account keeps no label.
async function userLabels(db: SupabaseClient, ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)]
  const found = await Promise.all(unique.map((id) => db.auth.admin.getUserById(id)))
  const labels = new Map<string, string>()
  unique.forEach((id, i) => {
    const user = found[i]?.data.user
    const label = user?.email || user?.phone
    if (label) labels.set(id, label)
  })
  return labels
}

const named = z.array(z.object({ id: z.string(), name: z.string() }))
const seriesRows = z.array(z.object({ id: z.string(), slug: z.string(), name_zh: z.string() }))

async function nameMap(db: SupabaseClient, table: 'orgs' | 'templates', ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const rows = named.parse(ok(await db.from(table).select('id,name').in('id', [...new Set(ids)]), table))
  return new Map(rows.map((row) => [row.id, row.name]))
}

async function seriesMap(db: SupabaseClient, ids: readonly string[], slugs: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0 && slugs.length === 0) return new Map()
  const filters = [ids.length ? `id.in.(${[...new Set(ids)].join(',')})` : null, slugs.length ? `slug.in.(${[...new Set(slugs)].join(',')})` : null].filter(Boolean)
  const rows = seriesRows.parse(ok(await db.from('template_series').select('id,slug,name_zh').or(filters.join(',')), 'series'))
  return new Map(rows.flatMap((row) => [[row.id, row.name_zh], [row.slug, row.name_zh]] as const))
}

export type LabelNeeds = { users: string[]; orgs: string[]; templates: string[]; series: string[]; seriesSlugs: string[] }

export async function readLabels(db: SupabaseClient, needs: LabelNeeds): Promise<Labels> {
  const [users, orgs, templates, series] = await Promise.all([
    userLabels(db, needs.users),
    nameMap(db, 'orgs', needs.orgs),
    nameMap(db, 'templates', needs.templates),
    seriesMap(db, needs.series, needs.seriesSlugs),
  ])
  return { users, orgs, templates, series }
}
