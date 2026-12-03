import Link from 'next/link'
import { Button } from '@/core/ui/button'
import { Input } from '@/core/ui/input'
import { BATCH_COPY as B } from './promo-batch-copy'
import type { PromoListFilter } from './promo-list-read'
import { href, promoPath } from './query'

// A plain GET form over the promo tab's sheet table: month (default this month), state, enterprise.

const STATES = ['pending', 'granted', 'rejected', 'lapsed', 'voided'] as const
const SELECT = 'h-9 rounded-md border border-input bg-background px-2'

/** The last 18 UTC months, newest first, plus the chosen one when it is older. */
export function monthOptions(now: Date, chosen: string): string[] {
  const out: string[] = []
  for (let i = 0; i < 18; i++) out.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7))
  return chosen !== 'all' && !out.includes(chosen) ? [...out, chosen] : out
}

export function PromoFilters({ filter, now }: { filter: PromoListFilter; now: Date }) {
  return (
    <form method="get" action={promoPath} role="search" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="tab" value="promo" />
      <label className="grid gap-1 text-sm">
        <span>{B.filterMonth}</span>
        <select key={filter.month} name="month" defaultValue={filter.month} className={SELECT}>
          <option value="all">{B.allMonths}</option>
          {monthOptions(now, filter.month).map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        <span>{B.filterState}</span>
        <select key={filter.state ?? ''} name="sheet" defaultValue={filter.state ?? ''} className={SELECT}>
          <option value="">{B.allStates}</option>
          {STATES.map((s) => <option key={s} value={s}>{B.states[s]}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        <span>{B.filterOrg}</span>
        <Input name="q" defaultValue={filter.q ?? ''} maxLength={120} placeholder={B.filterOrgPlaceholder} className="w-56 max-w-full" />
      </label>
      <Button type="submit">{B.filter}</Button>
      <Link href={href({ tab: 'promo' }, promoPath)} className="inline-flex min-h-9 items-center text-sm text-muted-foreground underline-offset-4 hover:underline">{B.clear}</Link>
    </form>
  )
}

export function PromoPager({ filter, pages }: { filter: PromoListFilter; pages: number }) {
  if (pages <= 1) return null
  const at = (page: number) => href({ tab: 'promo', month: filter.month, sheet: filter.state, q: filter.q, page: page > 1 ? String(page) : undefined }, promoPath)
  return (
    <nav className="flex items-center gap-4 text-sm" aria-label={B.pageOf(filter.page, pages)}>
      {filter.page > 1 ? <Link className="text-primary hover:underline" href={at(filter.page - 1)}>{B.prev}</Link> : null}
      <span className="text-muted-foreground">{B.pageOf(filter.page, pages)}</span>
      {filter.page < pages ? <Link className="text-primary hover:underline" href={at(filter.page + 1)}>{B.next}</Link> : null}
    </nav>
  )
}
