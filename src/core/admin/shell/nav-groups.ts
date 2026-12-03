import { SHELL_COPY, type AdminNavGroupKey } from './copy'
import { currentItem, type AdminNavItem } from './nav-items'

// folds: the group starts closed and remembers what the admin chose (use-open-groups.ts).
// The daily four never fold (Owner 2026-12-03).
const GROUPS: readonly { key: AdminNavGroupKey; folds: boolean }[] = [
  { key: 'workbench', folds: false },
  { key: 'users', folds: false },
  { key: 'orgs', folds: false },
  { key: 'templates', folds: false },
  { key: 'finance', folds: true },
  { key: 'promo', folds: true },
  { key: 'content', folds: true },
  { key: 'system', folds: true },
]

// count: the group's to-dos added up, shown on its heading while it is closed.
// current: the group holds the page on screen, so it is open whatever was remembered.
export type AdminNavGroup = {
  key: AdminNavGroupKey
  label: string
  folds: boolean
  items: readonly AdminNavItem[]
  count: number
  current: boolean
}

// The flat list sorted into its groups, in sidebar order. A group with no visible entry (the
// wishlist and the gallery can both be off) is left out.
export function navGroups(items: readonly AdminNavItem[], pathname: string): AdminNavGroup[] {
  const active = currentItem(pathname, items)
  return GROUPS.flatMap(({ key, folds }) => {
    const own = items.filter((item) => item.group === key)
    if (own.length === 0) return []
    const count = own.reduce((sum, item) => sum + (item.count ?? 0), 0)
    return [{ key, label: SHELL_COPY.groups[key], folds, items: own, count, current: active?.group === key }]
  })
}
