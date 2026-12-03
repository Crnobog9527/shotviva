import { z } from 'zod'

import { flatParams, parsePage, parsePageSize, parseSort, type ListQuery, type SortState } from '../ui/data-list/list-url'
import { AUDIT_KINDS, type AuditKind } from './catalog'

// 操作记录 filters (DESIGN §7.1 §6), read from the address so a filtered view can be bookmarked or
// shared. Anything that does not parse is dropped rather than failing the page.

export const AUDIT_PATH = '/admin/audit'
export const AUDIT_PAGE_SIZES = [30, 50, 100] as const
export const AUDIT_FILTER_KEYS = ['q', 'kind', 'actor', 'from', 'to'] as const
const SORT_DEFAULT: SortState = { column: 'time', descending: true }

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const schema = z.object({
  // The object: an email or part of one, a phone, an org's name or SV number, a template id.
  q: z.string().trim().min(1).max(120).optional().catch(undefined),
  kind: z.enum(AUDIT_KINDS).optional().catch(undefined),
  actor: z.uuid().optional().catch(undefined),
  // Beijing calendar days, inclusive.
  from: day.optional().catch(undefined),
  to: day.optional().catch(undefined),
})

export type AuditFilters = {
  q?: string
  kind?: AuditKind
  actor?: string
  from?: string
  to?: string
  page: number
  size: number
  sort: SortState
  /** What the address carried, cleaned: the base for every link the page builds. */
  query: ListQuery
}

type SearchParams = Record<string, string | string[] | undefined>

export function parseAuditFilters(params: SearchParams): AuditFilters {
  const flat = flatParams(params)
  const parsed = schema.parse(flat)
  const page = parsePage(flat.page)
  const size = parsePageSize(flat.size, AUDIT_PAGE_SIZES)
  const sort = parseSort(flat.sort, ['time'], SORT_DEFAULT)
  const query: Record<string, string | undefined> = { ...parsed }
  if (page > 1) query.page = String(page)
  if (size !== AUDIT_PAGE_SIZES[0]) query.size = String(size)
  if (!sort.descending) query.sort = 'time'
  return { ...parsed, page, size, sort, query }
}

// Beijing midnight of a YYYY-MM-DD day as an ISO instant; plusDays 1 gives the exclusive end.
export function beijingDayStart(value: string, plusDays = 0): string {
  return new Date(Date.parse(`${value}T00:00:00+08:00`) + plusDays * 86_400_000).toISOString()
}
