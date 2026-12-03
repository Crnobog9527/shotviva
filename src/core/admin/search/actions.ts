'use server'

import { z } from 'zod'

import { createAdminSupabase, requireAdmin } from '@/core/auth'

import { MAX_QUERY, searchable, type SearchGroup } from './results'
import { searchAdmin } from './search'

// The top bar's search box (DESIGN §7.1 §1). Its own endpoint: requireAdmin() first (a non-admin
// gets the same 404 as the pages), then the query is checked, then the reads. Read-only; the
// query text is neither logged nor stored.
export async function adminSearchAction(query: unknown): Promise<SearchGroup[]> {
  await requireAdmin()
  const parsed = z.string().max(MAX_QUERY * 2).safeParse(query)
  const q = parsed.success ? searchable(parsed.data) : null
  if (!q) return []
  return searchAdmin(createAdminSupabase(), q)
}
