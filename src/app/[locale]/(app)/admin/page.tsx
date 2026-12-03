import type { Metadata } from 'next'
import { Suspense } from 'react'

import { AdminPage, BusinessBand, OVERVIEW_COPY, parseRange, TodayBand, TrafficBand } from '@/core/admin'
import { requireAdmin } from '@/core/auth'
import { siteHasGallery } from '@/core/gallery'
import { isWishlistEnabled } from '@/core/wishlist'
import { GENERATION_COST_USD } from '@/modules/image'
import { site } from '@/site/site.config'

// /admin workbench (ARCHITECTURE §10): band ① what to do today, then the business numbers. Each
// band reads inside its own Suspense, so a slow or failing read leaves the other bands up.
export const instant = false

export const metadata: Metadata = { title: OVERVIEW_COPY.title }

function BandSkeleton({ rows }: { rows: number }) {
  return <div aria-hidden className="grid animate-pulse gap-3">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-20 rounded-lg bg-muted/50" />)}</div>
}

export default async function AdminOverviewPage({ searchParams }: PageProps<'/[locale]/admin'>) {
  await requireAdmin()
  const range = parseRange((await searchParams).range)
  const flags = { wishlist: await isWishlistEnabled(site), gallery: siteHasGallery(site) }
  return (
    <AdminPage title={OVERVIEW_COPY.title}>
      <Suspense fallback={<BandSkeleton rows={1} />}>
        <TodayBand flags={flags} />
      </Suspense>
      <Suspense fallback={<BandSkeleton rows={3} />}>
        <BusinessBand unitCost={GENERATION_COST_USD} />
      </Suspense>
      <Suspense key={range} fallback={<BandSkeleton rows={3} />}>
        <TrafficBand range={range} />
      </Suspense>
    </AdminPage>
  )
}
