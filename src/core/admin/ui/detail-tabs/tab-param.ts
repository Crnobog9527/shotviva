// Which tab a detail shows lives in the address (DESIGN §7.1 详情), so a reload or a shared link
// opens the same tab. Pure, so the user dialog and later details (企业, 模板) share one rule.

// The tab named in the address when it is one of `ids`, else the fallback.
export function parseTab<T extends string>(value: string | null | undefined, ids: readonly T[], fallback: T): T {
  return ids.find((id) => id === value) ?? fallback
}

// The address with `param` set to `tab`, or without it when `tab` is null (the default tab keeps
// the address short). Other query params and the hash are kept.
export function withTabParam(href: string, param: string, tab: string | null): string {
  const url = new URL(href, 'http://admin.local')
  if (tab) url.searchParams.set(param, tab)
  else url.searchParams.delete(param)
  return `${url.pathname}${url.search}${url.hash}`
}

// The tab an arrow key moves to: wraps around both ends; Home and End jump to the ends.
export function stepTab<T extends string>(ids: readonly T[], current: T, key: string): T | null {
  const at = ids.indexOf(current)
  if (key === 'Home') return ids[0] ?? null
  if (key === 'End') return ids.at(-1) ?? null
  if (key === 'ArrowRight') return ids[(at + 1) % ids.length] ?? null
  if (key === 'ArrowLeft') return ids[(at - 1 + ids.length) % ids.length] ?? null
  return null
}
