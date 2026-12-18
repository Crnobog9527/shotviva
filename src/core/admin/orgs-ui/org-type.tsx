import Link from 'next/link'

import type { OrgSetup } from '@/core/org/ui/org-setup'
import { cn } from '@/core/ui/cn'

import { ORGS_COPY as COPY } from '../orgs/copy'
import type { OrgSort } from '../orgs/pools'
import { ORG_SETUPS, orgListHref, type OrgSetupCounts } from '../orgs/setup-filter'
import { StatusBadge } from '../ui/status-badge'

// What the org has switched on, one label each; an org with neither says so in grey. While the
// site-wide program switch is off (`programOn` false) an org's affiliate switch does nothing, so its
// label turns grey and says why (Owner 2026-12-18).
export function OrgTypeBadges({ setup, programOn = true }: { setup: OrgSetup; programOn?: boolean }) {
  if (setup === 'off') return <StatusBadge tone="idle">{COPY.typeOff}</StatusBadge>
  return (
    <span className="inline-flex flex-wrap gap-1">
      {setup !== 'affiliate' ? <StatusBadge tone="info">{COPY.typeWorkspace}</StatusBadge> : null}
      {setup !== 'workspace'
        ? programOn
          ? <StatusBadge tone="info">{COPY.typeAffiliate}</StatusBadge>
          : <span title={COPY.typeAffiliatePausedHint}><StatusBadge tone="idle">{COPY.typeAffiliatePaused}</StatusBadge></span>
        : null}
    </span>
  )
}

const CHIP = 'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors'

type ChipsProps = { counts: OrgSetupCounts; current: OrgSetup | null; q: string; sort: OrgSort }

// One-click filters above the table (DESIGN §7.1.2): real links, so the choice is in the address
// and survives a reload. Each shows how many of the orgs found fall under it; a kind with none
// is left out unless it is the one picked.
export function OrgTypeChips({ counts, current, q, sort }: ChipsProps) {
  const chips = [
    { key: null, label: COPY.typeAll, count: counts.all },
    ...ORG_SETUPS.filter((setup) => counts[setup] > 0 || setup === current).map((setup) => ({ key: setup, label: COPY.types[setup], count: counts[setup] })),
  ]
  return (
    <nav aria-label={COPY.typeLabel} className="flex flex-wrap gap-2">
      {chips.map((chip) => {
        const on = chip.key === current
        return (
          <Link
            key={chip.key ?? 'all'}
            href={orgListHref({ q, type: chip.key, sort })}
            aria-current={on ? 'true' : undefined}
            className={cn(CHIP, on ? 'border-transparent bg-foreground text-background' : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground')}
          >
            {chip.label}
            <span className="font-mono text-xs tabular-nums">{chip.count}</span>
          </Link>
        )
      })}
    </nav>
  )
}
