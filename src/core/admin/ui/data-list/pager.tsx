import Link from 'next/link'

import { cn } from '@/core/ui/cn'

import { DATA_LIST_COPY as COPY } from './copy'
import { listHref, pageCount, PAGE_KEY, SIZE_KEY, type ListQuery } from './list-url'
import { PageSizeSelect } from './page-size-select'

type Props = { path: string; query: ListQuery; page: number; size: number; sizes: readonly number[]; total: number }

const EDGE = 'inline-flex h-11 items-center rounded-md px-3 text-sm md:h-9'

// The one pager (DESIGN §7.1 §2): 共 N 条, page size, 上一页 / 下一页. Every link keeps the filters.
export function Pager({ path, query, page, size, sizes, total }: Props) {
  const pages = pageCount(total, size)
  const sizeHrefs = Object.fromEntries(sizes.map((option) => [option, listHref(path, query, { [SIZE_KEY]: option === sizes[0] ? undefined : String(option), [PAGE_KEY]: undefined })]))
  return (
    <nav aria-label={COPY.pager} className="flex flex-wrap items-center gap-3 text-sm">
      <span className="text-muted-foreground tabular-nums">{COPY.total(total)}</span>
      <PageSizeSelect sizes={sizes} size={size} hrefs={sizeHrefs} />
      <div className="ml-auto flex items-center gap-1">
        <Edge href={page > 1 ? listHref(path, query, { [PAGE_KEY]: String(page - 1) }) : null} label={COPY.previous} />
        <span className="px-2 text-muted-foreground tabular-nums">{COPY.pageOf(Math.min(page, pages), pages)}</span>
        <Edge href={page < pages ? listHref(path, query, { [PAGE_KEY]: String(page + 1) }) : null} label={COPY.next} />
      </div>
    </nav>
  )
}

function Edge({ href, label }: { href: string | null; label: string }) {
  if (!href) return <span className={cn(EDGE, 'text-muted-foreground/50')} aria-disabled="true">{label}</span>
  return (
    <Link href={href} className={cn(EDGE, 'text-primary hover:bg-accent')}>
      {label}
    </Link>
  )
}
