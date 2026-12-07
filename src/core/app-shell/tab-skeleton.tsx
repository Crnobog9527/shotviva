'use client'

import { useTranslations } from 'next-intl'

import type { TabIcon } from './tab-icons'
import { TabSkeletonBody } from './tab-skeleton-body'
import { TabRootHeader } from './tab-root-header'

// A tab's outline while the router fetches it (TabPendingOutline): the tab-root header with the tab's
// own title, as the page will draw it, and grey blocks where its content goes (DESIGN §7.1.8, the
// admin's AdminLoading). Drawn in the browser from what the bar already knows, so it needs no
// request; it takes the page's room (the wide column) so the real page replaces it without a jump.
export function TabSkeleton({ icon, label }: { icon: TabIcon; label: string }) {
  const t = useTranslations('app.tabs')
  return (
    <div role="status" aria-label={t('opening', { tab: label })} data-route-loading={icon} className="content-column w-full flex-1 pb-6">
      <TabRootHeader title={label} />
      <TabSkeletonBody icon={icon} />
    </div>
  )
}
