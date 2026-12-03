// The top bar's search (DESIGN §7.1 §1): what one hit is, and how hits are grouped and capped.
// Pure, shared by the server action and the dropdown.

export const SEARCH_KINDS = ['user', 'order', 'org', 'job', 'template'] as const
export type SearchKind = (typeof SEARCH_KINDS)[number]

export const SEARCH_KIND_LABELS: Readonly<Record<SearchKind, string>> = {
  user: '用户',
  order: '订单',
  org: '企业',
  job: '出图',
  template: '模板',
}

/**
 * One hit. `userId` set: the hit opens that user's detail dialog over the current page;
 * otherwise it navigates to `href`. `href` is always a working
 * address, for a new tab or a copied link.
 */
export type SearchHit = { kind: SearchKind; key: string; label: string; hint: string | null; href: string; userId: string | null }

export type SearchGroup = { kind: SearchKind; label: string; hits: SearchHit[] }

export const MIN_QUERY = 2
export const MAX_QUERY = 120
export const PER_KIND = 5

/** The query as searched: trimmed; null when too short or too long to search. */
export function searchable(raw: string): string | null {
  const q = raw.trim()
  return q.length >= MIN_QUERY && q.length <= MAX_QUERY ? q : null
}

/** Hits grouped in a fixed kind order, duplicates dropped, at most PER_KIND per kind. */
export function groupHits(hits: readonly SearchHit[]): SearchGroup[] {
  const seen = new Set<string>()
  return SEARCH_KINDS.map((kind) => {
    const own = hits.filter((hit) => hit.kind === kind && !seen.has(`${kind}:${hit.key}`) && seen.add(`${kind}:${hit.key}`))
    return { kind, label: SEARCH_KIND_LABELS[kind], hits: own.slice(0, PER_KIND) }
  }).filter((group) => group.hits.length > 0)
}

/** The hit Enter opens: the first one shown. */
export function firstHit(groups: readonly SearchGroup[]): SearchHit | null {
  return groups[0]?.hits[0] ?? null
}

/** Hits in the order they are shown, for arrow-key moves. */
export function flatHits(groups: readonly SearchGroup[]): SearchHit[] {
  return groups.flatMap((group) => group.hits)
}
