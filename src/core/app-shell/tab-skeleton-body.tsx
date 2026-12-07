import type { ReactNode } from 'react'

import { cn } from '../ui/cn'
import type { TabIcon } from './tab-icons'

const BLOCK = 'rounded-md bg-muted motion-safe:animate-pulse'

// Grey blocks where a tab's content goes (DESIGN §7.1.8, as the admin's AdminLoading): under the
// header of the tab's outline while it is fetched (TabSkeleton), and in the pages' own Suspense
// fallbacks, so a prefetched App Shell shows the page's shape instead of a header over nothing
// until the account's data streams in from sfo1. No hooks, no data: it renders the same in the
// prerendered shell and in the browser.
export function TabSkeletonBody({ icon }: { icon: TabIcon }) {
  return (
    <div aria-hidden="true" className="px-(--gutter) pt-5">
      {BODIES[icon]}
    </div>
  )
}

const repeat = (count: number) => Array.from({ length: count }, (_, index) => index)

const BODIES: Record<TabIcon, ReactNode> = {
  // Category chips over the template cards (two across on phones, four from md).
  create: (
    <>
      <div className="mb-4 flex gap-2 overflow-hidden">
        {repeat(5).map((key) => (
          <div key={key} className={cn(BLOCK, 'h-9 w-20 shrink-0 rounded-full')} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {repeat(8).map((key) => (
          <div key={key} className={cn(BLOCK, 'aspect-[4/5] rounded-lg')} />
        ))}
      </div>
    </>
  ),
  // The works grid: square thumbnails, three across on phones.
  photos: (
    <div className="grid grid-cols-3 gap-1.5 md:grid-cols-5 md:gap-3">
      {repeat(15).map((key) => (
        <div key={key} className={cn(BLOCK, 'aspect-square rounded-sm md:rounded-md')} />
      ))}
    </div>
  ),
  // The wall: request cards in a column.
  wishlist: (
    <div className="grid gap-3 md:grid-cols-2">
      {repeat(4).map((key) => (
        <div key={key} className={cn(BLOCK, 'h-36 rounded-lg')} />
      ))}
    </div>
  ),
  // The pass and the credits, then the settings rows.
  account: (
    <div className="grid gap-3">
      <div className="grid gap-3 md:grid-cols-[3fr_2fr]">
        <div className={cn(BLOCK, 'h-44 rounded-lg')} />
        <div className={cn(BLOCK, 'h-44 rounded-lg')} />
      </div>
      {repeat(4).map((key) => (
        <div key={key} className={cn(BLOCK, 'h-14 rounded-lg')} />
      ))}
    </div>
  ),
}
