'use client'

import { useTranslations } from 'next-intl'

import type { Balance, CreditPool } from '@/core/billing/pools'
import { ResponsiveSheet } from '@/core/ui/responsive-sheet'

type Props = { open: boolean; onOpenChange(open: boolean): void; total: number; balance: Balance; nested: boolean; onPick(pool: CreditPool): void }

// Which credits pay this batch (Owner 2026-12-01, 2051): asked once, only when both of an org
// member's shares cover the whole batch (one pool per batch, 2042). Nothing is picked in advance;
// a tap starts the batch with that pool.
export function PoolSheet({ open, onOpenChange, total, balance, nested, onPick }: Props) {
  const t = useTranslations('app.matrix.pool')
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={t('title')} description={t('line', { total })} nested={nested}>
      <div className="mt-3 grid gap-2">
        {(['paid', 'free'] as const).map((pool) => (
          <button
            key={pool}
            type="button"
            onClick={() => onPick(pool)}
            className="press hairline grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[16px] bg-card px-3.5 py-3 text-left"
          >
            <span className="min-w-0">
              <b className="block text-label font-semibold">{t(pool === 'paid' ? 'paid' : 'promo')}</b>
              <span className="block text-caption text-muted-foreground">{t(pool === 'paid' ? 'paidUse' : 'promoUse')}</span>
            </span>
            <span className="text-right text-caption text-muted-foreground">{t('left', { count: balance[pool] })}</span>
          </button>
        ))}
      </div>
    </ResponsiveSheet>
  )
}
