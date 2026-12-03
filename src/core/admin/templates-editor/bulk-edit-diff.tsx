'use client'

import type { BulkPriceRow, BulkPriceTier } from '../templates/bulk-edit-rules'
import { bulkDiffCopy as COPY } from './bulk-diff-copy'

const TIER = { '1k': '1K', '2k': '2K', '4k': '4K' } as const
const num = (value: number | null) => (value === null ? COPY.noPrice : String(value))

// 原价 → 新价 for every ticked template; a tier under the floor is red with how far it falls
// short. Unchanged templates are counted, not listed.
export function BulkPriceDiff({ rows }: { rows: readonly BulkPriceRow[] }) {
  const changed = rows.filter((row) => row.changed)
  const same = rows.length - changed.length
  const low = new Set(rows.filter((row) => row.tiers.some((tier) => tier.short)).map((row) => row.id)).size
  return (
    <div data-testid="bulk-price-diff" className="grid gap-1">
      <p className="font-medium">{COPY.diffTitle(changed.length)}</p>
      {low > 0 ? <p className="text-destructive text-xs">{COPY.diffLow(low)}</p> : null}
      <ul className="max-h-56 overflow-y-auto rounded-md border p-3">
        {changed.map((row) => (
          <li key={row.id} className="grid gap-0.5 py-1">
            <span className="min-w-0 truncate">{row.name}</span>
            <span className="flex flex-wrap gap-x-4 text-xs tabular-nums">{row.tiers.map((tier) => <Tier key={tier.resolution} tier={tier} />)}</span>
          </li>
        ))}
      </ul>
      {same > 0 ? <p className="text-muted-foreground text-xs">{COPY.diffSame(same)}</p> : null}
    </div>
  )
}

function Tier({ tier }: { tier: BulkPriceTier }) {
  const moved = tier.before !== tier.after
  return (
    <span className={tier.short ? 'text-destructive font-medium' : moved ? undefined : 'text-muted-foreground'} data-short={tier.short ? 'true' : undefined}>
      {moved ? `${TIER[tier.resolution]} ${num(tier.before)} → ${num(tier.after)}` : `${TIER[tier.resolution]} ${num(tier.after)}`}
      {tier.short ? `（低于下限 ${tier.short.floor}，差 ${tier.short.by}）` : null}
    </span>
  )
}
