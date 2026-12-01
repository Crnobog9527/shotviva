'use client'

import { ChevronDownIcon, XIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { MatrixCell } from './matrix-state'

// A result's tier and price on the right of its row (Owner 2026-11-28). It opens the tier sheet
// (which also skips or brings back the result). Every tier is paid credits (2051), so every chip
// carries the safelight rim.
export function TierChip({ cell, onOpen }: { cell: MatrixCell; onOpen(): void }) {
  const t = useTranslations('app.matrix.review')
  if (cell.removed) {
    return (
      <button type="button" onClick={onOpen} className="press inline-flex h-10 items-center gap-1.5 rounded-[12px] px-3 text-caption whitespace-nowrap text-muted-foreground shadow-[inset_0_0_0_1px_var(--input)] [background:repeating-linear-gradient(135deg,transparent_0_6px,var(--wash)_6px_8px)]">
        <XIcon aria-hidden="true" className="size-4" />
        {t('skippedChip')}
      </button>
    )
  }
  const tier = (cell.tier ?? '2k').toUpperCase()
  const pool = t('tierPaid')
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t('tierChip', { tier: `${tier} ${pool}`, credits: cell.credits })}
      className="press chosen inline-flex h-10 items-center gap-1.5 rounded-[12px] pr-2.5 pl-3 text-caption whitespace-nowrap"
    >
      <b className="font-semibold">{tier}</b>
      <span className="text-bone-dim max-md:hidden">{pool}</span>
      <span className="font-mono text-bone-dim">{cell.credits}</span>
      {cell.tiers.length > 1 ? <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" /> : null}
    </button>
  )
}
