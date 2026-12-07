'use client'

import { useEffect, useState } from 'react'

import { usePathname } from '../i18n/navigation'
import type { TabIcon } from './tab-icons'
import { pendingTab, setTabPending, useTabPending } from './tab-pending'
import { TabSkeleton } from './tab-skeleton'

// How long a tapped tab may take before its outline replaces the page. A tab whose App Shell is
// prefetched lands in well under this (80-150 ms on a throttled phone), so it never flashes the
// outline; the bar has already marked the tab, which is the tap's first answer.
export const OUTLINE_AFTER_MS = 120

type Tab = { href: `/${string}`; label: string; icon: TabIcon }

// First in the app layout's <main>, before the page. While a tab tapped in the bar is on its way
// (tab-pending.ts), it draws that tab's outline, so the tap is answered before the cross-border
// round trip ends; globals-body.css hides the page after it, which stays mounted until the
// router's commit replaces it. It reads the pathname, so the layout renders it in its own
// Suspense: the page's prerendered shell never waits for it (a dynamic-param page has no
// pathname at build time).
export function TabPendingOutline({ tabs }: { tabs: readonly Tab[] }) {
  // Create's app shell is drawn as Create (tab-bar.tsx).
  const pathname = usePathname().replace(/^\/app-shell(?=\/)/, '')
  const target = pendingTab(useTabPending(), pathname)
  // The tap whose delay has run out.
  const [late, setLate] = useState(0)
  const seq = target?.seq ?? 0

  useEffect(() => {
    if (!seq) return
    const timer = setTimeout(() => setLate(seq), OUTLINE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [seq])

  // Landed (or went somewhere else: back, a redirect): nothing is pending any more.
  useEffect(() => setTabPending(null), [pathname])

  const tab = target && late === target.seq ? tabs.find((item) => item.href === target.href) : undefined
  return tab ? <TabSkeleton icon={tab.icon} label={tab.label} /> : null
}
