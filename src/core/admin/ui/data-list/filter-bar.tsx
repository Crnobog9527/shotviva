import Link from 'next/link'
import type { ReactNode } from 'react'

import { Button } from '@/core/ui/button'
import { Input } from '@/core/ui/input'

import { DATA_LIST_COPY as COPY } from './copy'
import { hasFilters, SIZE_KEY, SORT_KEY, type ListQuery } from './list-url'

type Search = { name: string; label: string; placeholder: string }

type Props = {
  path: string
  query: ListQuery
  /** The filter keys this bar sets; 清除筛选 shows while any of them is in the address. */
  filterKeys: readonly string[]
  search?: Search
  children?: ReactNode
}

// One row above the table (DESIGN §7.1 §2): search on the left, the filters, 清除筛选 on the right.
// A GET form to the list's own path, so every filter is in the address and a submit starts again
// from page 1; sort and page size ride along as hidden fields. Works before the page's script loads.
export function FilterBar({ path, query, filterKeys, search, children }: Props) {
  const filtered = hasFilters(query, filterKeys)
  return (
    <form action={path} role="search" className="flex flex-wrap items-end gap-3">
      {search ? (
        <FilterField label={search.label} className="min-w-48 flex-[2_1_16rem]">
          <Input name={search.name} type="search" defaultValue={query[search.name] ?? ''} placeholder={search.placeholder} className="text-base md:text-sm" />
        </FilterField>
      ) : null}
      {children}
      {[SORT_KEY, SIZE_KEY].map((key) => (query[key] ? <input key={key} type="hidden" name={key} value={query[key]} /> : null))}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline">
          {COPY.filter}
        </Button>
        {filtered ? (
          <Link href={clearHref(path, query)} className="text-sm whitespace-nowrap text-primary hover:underline">
            {COPY.clear}
          </Link>
        ) : null}
      </div>
    </form>
  )
}

// Clearing keeps how the list is shown (sort, page size) and drops every filter and the page.
function clearHref(path: string, query: ListQuery): string {
  const params = new URLSearchParams()
  for (const key of [SORT_KEY, SIZE_KEY]) if (query[key]) params.set(key, query[key])
  const search = params.toString()
  return search ? `${path}?${search}` : path
}

export function FilterField({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`grid min-w-0 gap-1 text-sm ${className ?? 'flex-[1_1_10rem]'}`}>
      <span className="font-medium">{label}</span>
      {children}
    </label>
  )
}
