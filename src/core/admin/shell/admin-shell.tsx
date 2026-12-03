import Link from 'next/link'
import type { ReactNode } from 'react'

import { GlobalSearch } from '../search/global-search'
import { AdminMobileNav, AdminSidebar } from './admin-nav'
import { SHELL_COPY } from './copy'
import { ModuleTabBar } from './module-tab-bar'
import type { AdminNavItem } from './nav-items'

type Props = { items: readonly AdminNavItem[]; email: string | null; children: ReactNode }

// Admin frame (DESIGN §7): top bar with the search, the account and a way back to the site, left nav on
// desktop, a dropdown on phones. B tokens only; no separate admin theme.
export function AdminShell({ items, email, children }: Props) {
  return (
    <div data-admin-shell="" className="flex min-h-dvh flex-1 flex-col">
      <header className="flex min-h-14 items-center gap-3 border-b border-border px-4 md:px-6">
        <span className="font-semibold">{SHELL_COPY.brand}</span>
        {/* Search everything (DESIGN §7.1 §1): a box from md up, an icon on phones. */}
        <GlobalSearch />
        <span className="hidden min-w-0 truncate text-sm text-muted-foreground sm:block md:ml-auto">
          {SHELL_COPY.signedInAs}：{email ?? '—'}
        </span>
        {/* Back to the app, not the marketing home, which reads as signed out (DESIGN §6.9 item 4). */}
        <Link href="/generate" className="shrink-0 text-sm text-primary hover:underline">
          {SHELL_COPY.backToSite}
        </Link>
      </header>
      <AdminMobileNav items={items} />
      <div className="flex flex-1">
        <AdminSidebar items={items} />
        <div className="min-w-0 flex-1">
          <ModuleTabBar />
          {children}
        </div>
      </div>
    </div>
  )
}
