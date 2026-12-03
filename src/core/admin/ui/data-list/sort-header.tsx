import Link from 'next/link'
import type { ReactNode } from 'react'

import { DATA_LIST_COPY as COPY } from './copy'
import { listHref, nextSort, SORT_KEY, type ListQuery, type SortState } from './list-url'

type Props = { path: string; query: ListQuery; column: string; sort: SortState; children: ReactNode }

// A sortable column header (DESIGN §7.1 §2): a click sorts by it, a second click flips it; the
// current column carries an arrow. Sorting keeps the filters and starts again from page 1.
export function SortHeader({ path, query, column, sort, children }: Props) {
  const active = sort.column === column
  const href = listHref(path, query, { [SORT_KEY]: nextSort(sort, column), page: undefined })
  return (
    <Link href={href} className="inline-flex items-center gap-1 hover:text-foreground" aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}>
      {children}
      {active ? (
        <>
          <span aria-hidden="true">{sort.descending ? '↓' : '↑'}</span>
          <span className="sr-only">{sort.descending ? COPY.sortedDesc : COPY.sortedAsc}</span>
        </>
      ) : null}
    </Link>
  )
}
