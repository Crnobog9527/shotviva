// The one admin list (DESIGN §7.1 §2): filters, search, sort, page and page size all live in the
// address, so a refresh or a pasted link shows the same list. Pure helpers shared by every list
// built on the data-list pieces; each list owns its own keys and parsing of their values.

export type ListQuery = Readonly<Record<string, string | undefined>>

export const PAGE_KEY = 'page'
export const SIZE_KEY = 'size'
export const SORT_KEY = 'sort'

// Keys that only move through the list; any other key is a filter, and changing one starts the
// list again from page 1.
const PAGING_KEYS = new Set([PAGE_KEY, SIZE_KEY, SORT_KEY])

type SearchParams = Record<string, string | string[] | undefined>

/** The first value of each parameter, trimmed; empty values dropped. */
export function flatParams(params: SearchParams): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, raw] of Object.entries(params)) {
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim()
    if (value) out[key] = value
  }
  return out
}

/**
 * The list's address with some keys changed. Empty or undefined values drop out; a patch that
 * touches a filter also drops the page. Keys keep a stable order (the query's, then the patch's)
 * so the same list has one address.
 */
export function listHref(path: string, query: ListQuery, patch: ListQuery = {}): string {
  const touchesFilter = Object.keys(patch).some((key) => !PAGING_KEYS.has(key))
  const next: Record<string, string | undefined> = { ...query, ...patch }
  if (touchesFilter && !(PAGE_KEY in patch)) delete next[PAGE_KEY]
  if (next[PAGE_KEY] === '1') delete next[PAGE_KEY]
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(next)) if (value) params.set(key, value)
  const search = params.toString()
  return search ? `${path}?${search}` : path
}

/** Page number from the address: a whole number from 1 to 10,000, else 1. */
export function parsePage(value: string | undefined): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1
}

/** Page size from the address, only one of the list's offered sizes; else the first one. */
export function parsePageSize(value: string | undefined, sizes: readonly number[]): number {
  const size = Number(value)
  return sizes.includes(size) ? size : (sizes[0] ?? 30)
}

export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size))
}

/** Rows to skip for this page (offset paging; admin lists are small enough for it). */
export function pageOffset(page: number, size: number): number {
  return (page - 1) * size
}

export type SortState = { column: string; descending: boolean }

/** `?sort=created` ascending, `?sort=-created` descending; unknown columns give the default. */
export function parseSort(value: string | undefined, columns: readonly string[], fallback: SortState): SortState {
  if (!value) return fallback
  const descending = value.startsWith('-')
  const column = descending ? value.slice(1) : value
  return columns.includes(column) ? { column, descending } : fallback
}

/** The sort value a click on this column's header asks for: flip it if current, else newest-first. */
export function nextSort(current: SortState, column: string): string {
  const descending = current.column === column ? !current.descending : true
  return descending ? `-${column}` : column
}

/** Whether any of these filter keys is set (the empty state tells "nothing yet" from "no match"). */
export function hasFilters(query: ListQuery, keys: readonly string[]): boolean {
  return keys.some((key) => Boolean(query[key]))
}
