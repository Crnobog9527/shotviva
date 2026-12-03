'use client'

import { useRouter } from 'next/navigation'

import { DATA_LIST_COPY as COPY } from './copy'
import { SELECT_CLASS } from './filter-select'

type Props = { sizes: readonly number[]; size: number; hrefs: Readonly<Record<number, string>> }

// Page size in the pager: picking one goes to that size's address (page 1, filters kept).
export function PageSizeSelect({ sizes, size, hrefs }: Props) {
  const router = useRouter()
  return (
    <select aria-label={COPY.pageSize} value={size} className={`${SELECT_CLASS} w-auto`} onChange={(event) => router.push(hrefs[Number(event.target.value)] ?? '')}>
      {sizes.map((option) => (
        <option key={option} value={option}>
          {COPY.perPage(option)}
        </option>
      ))}
    </select>
  )
}
