import Link from 'next/link'

import { cn } from '@/core/ui/cn'

import type { Page } from '../cursor'
import type { AdminCheckoutAttempt } from './unfinished'
import { UNFINISHED_COPY as COPY } from './unfinished-copy'
import { UnfinishedCards } from './unfinished-cards'
import { UnfinishedTable } from './unfinished-table'

type Props = { page: Page<AdminCheckoutAttempt>; cursor: string | null; all: boolean }

const BASE = '/admin/orders/unfinished'

export function unfinishedHref(all: boolean, cursor: string | null): string {
  const params = new URLSearchParams()
  if (all) params.set('all', '1')
  if (cursor) params.set('c', cursor)
  const query = params.toString()
  return query ? `${BASE}?${query}` : BASE
}

export function UnfinishedView({ page, cursor, all }: Props) {
  return (
    <div className="grid gap-4">
      <p className="max-w-3xl text-sm text-muted-foreground">{COPY.intro}</p>
      <p className="max-w-3xl text-sm text-muted-foreground">{COPY.waffoIntro}</p>
      <nav className="flex gap-2 text-sm" aria-label={COPY.title}>
        {([false, true] as const).map((value) => (
          <Link
            key={String(value)}
            href={unfinishedHref(value, null)}
            aria-current={value === all ? 'page' : undefined}
            className={cn('rounded-md border px-3 py-1', value === all ? 'border-primary bg-primary/10 font-medium' : 'border-border text-muted-foreground hover:text-foreground')}
          >
            {value ? COPY.filters.all : COPY.filters.unfinished}
          </Link>
        ))}
      </nav>
      {page.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{all ? COPY.emptyAll : COPY.empty}</p>
      ) : (
        <>
          <div className="hidden md:block">
            <UnfinishedTable rows={page.items} />
          </div>
          <UnfinishedCards rows={page.items} />
        </>
      )}
      <div className="flex gap-4 text-sm">
        {cursor ? (
          <Link href={unfinishedHref(all, null)} className="text-primary hover:underline">
            {COPY.first}
          </Link>
        ) : null}
        {page.nextCursor ? (
          <Link href={unfinishedHref(all, page.nextCursor)} className="text-primary hover:underline">
            {COPY.next}
          </Link>
        ) : null}
      </div>
    </div>
  )
}
