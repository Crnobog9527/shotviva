import { SHELL_COPY, type AdminNavGroupKey, type AdminNavKey } from './copy'

// count: a to-do number shown beside the label (open tickets, new inquiries), hidden at 0.
// covers: other pages the entry stands for (出图设置 covers pages under /admin/templates); the
// longest matching path decides which entry is current.
export type AdminNavItem = { key: AdminNavKey; group: AdminNavGroupKey; href: `/admin${string}`; label: string; count?: number; covers?: readonly string[] }

export const GENERATION_PAGES = ['/admin/templates/profiles', '/admin/templates/dishware', '/admin/templates/edit'] as const

// Grouped by the Owner's daily work (2026-12-03): the four groups he opens every day come first
// and stay open, the rest fold away (nav-groups.ts). Order inside a group is by how often the
// page is used.
const ITEMS: readonly { key: AdminNavKey; group: AdminNavGroupKey; href: `/admin${string}`; covers?: readonly string[] }[] = [
  { key: 'overview', group: 'workbench', href: '/admin' },
  // T74 (ARCHITECTURE §16.2a): traffic and conversion; folds into 工作台 with the workbench rebuild.
  { key: 'analytics', group: 'workbench', href: '/admin/analytics' },
  { key: 'users', group: 'users', href: '/admin/users' },
  { key: 'jobs', group: 'users', href: '/admin/jobs' },
  { key: 'tickets', group: 'users', href: '/admin/tickets' },
  // Was only reachable from a button on the users page.
  { key: 'suspicious', group: 'users', href: '/admin/users/suspicious' },
  // Enterprise customers (ARCHITECTURE §6.5, E3) and the inquiries that become them (§10.c).
  { key: 'orgs', group: 'orgs', href: '/admin/orgs' },
  { key: 'inquiries', group: 'orgs', href: '/admin/inquiries' },
  // The template area as three modules (Owner 2026-11-27, design/admin-templates-ux-plan.md):
  // 模板与系列, 首页展示 and
  // 出图设置, which gathers AI 供应商 with the generation pages that sat under /admin/templates.
  { key: 'templates', group: 'templates', href: '/admin/templates' },
  { key: 'home', group: 'templates', href: '/admin/home' },
  { key: 'generation', group: 'templates', href: '/admin/providers', covers: GENERATION_PAGES },
  { key: 'orders', group: 'finance', href: '/admin/orders' },
  // T82 (ARCHITECTURE §6.3 「后台拒付页」), next to the payments it is about.
  { key: 'disputes', group: 'finance', href: '/admin/disputes' },
  { key: 'products', group: 'finance', href: '/admin/products' },
  // T33 (ARCHITECTURE §10.0): reconciles what generation cost.
  { key: 'costs', group: 'finance', href: '/admin/costs' },
  { key: 'affiliates', group: 'promo', href: '/admin/affiliates' },
  { key: 'codes', group: 'promo', href: '/admin/codes' },
  // T108 (ARCHITECTURE §9 第 5 条): public works waiting for a person, next to the other review.
  { key: 'gallery', group: 'content', href: '/admin/gallery' },
  { key: 'requests', group: 'content', href: '/admin/requests' },
  { key: 'announcements', group: 'content', href: '/admin/announcements' },
  // "Featured on" directory badges in the marketing footer (ARCHITECTURE §10「页脚徽章」).
  { key: 'footerBadges', group: 'content', href: '/admin/footer-badges' },
  // The blog's posts (ARCHITECTURE §12.6).
  { key: 'blog', group: 'content', href: '/admin/blog' },
  // T29 (ARCHITECTURE §6.2 新功能抢先用).
  { key: 'features', group: 'system', href: '/admin/features' },
  // The audit log's page (DESIGN §7.1.6): who did what, when.
  { key: 'audit', group: 'system', href: '/admin/audit' },
  // Free works' tracking mark read back (ARCHITECTURE §6.2, 2026-11-22).
  { key: 'trace', group: 'system', href: '/admin/trace' },
  // A/B experiments (ARCHITECTURE §16.5); not in use yet, so last.
  { key: 'experiments', group: 'system', href: '/admin/experiments' },
]

const COUNTED: ReadonlySet<AdminNavKey> = new Set(['tickets', 'inquiries', 'gallery', 'affiliates', 'orgs'])

// orgs: promotion grant sheets waiting for a confirm (§6.5 渠道商推广积分), on 企业客户 since the
// sheets moved there (Owner 2026-12-03). affiliates: the personal program's own to-dos.
export type NavCounts = { tickets?: number; inquiries?: number; gallery?: number; affiliates?: number; orgs?: number }

// The review entry only exists while the wishlist does (ARCHITECTURE §15.6). 联盟营销 is always
// listed: its page holds the program's switch (Owner 2026-11-27); `affiliate` only gates its count. Tickets carry the
// open count (ARCHITECTURE §10 「站内工单」), inquiries the new ones (§10.c), 企业客户 the
// promotion grant sheets waiting for a confirm (§6.5 渠道商推广积分).
export function adminNavItems(
  flags: { wishlist: boolean; affiliate?: boolean; gallery?: boolean },
  counts: NavCounts = {},
): AdminNavItem[] {
  const visible = ITEMS.filter((item) => item.key !== 'requests' || flags.wishlist)
    .filter((item) => item.key !== 'gallery' || flags.gallery)
  return visible.map((item) => {
    const count = COUNTED.has(item.key) ? counts[item.key as keyof NavCounts] : undefined
    return { ...item, label: SHELL_COPY.nav[item.key], ...(count ? { count } : {}) }
  })
}

const trimmed = (path: string) => (path.length > 1 ? path.replace(/\/$/, '') : path)

// /admin is only current on itself; every other path also covers its sub-pages. A link's fragment
// does not count.
export function isCurrent(pathname: string, href: string): boolean {
  return matchLength(pathname, href) > 0
}

function matchLength(pathname: string, href: string): number {
  const path = trimmed(pathname)
  const base = href.split('#')[0]
  if (base === '/admin') return path === '/admin' ? base.length : 0
  return path === base || path.startsWith(`${base}/`) ? base.length : 0
}

// The most specific match wins: /admin/templates/profiles is 出图设置, not 模板与系列. On a tie
// the earlier entry wins.
export function bestMatch<T>(pathname: string, entries: readonly T[], pathsOf: (entry: T) => readonly string[]): T | undefined {
  let best: T | undefined
  let length = 0
  for (const entry of entries) {
    const longest = Math.max(0, ...pathsOf(entry).map((href) => matchLength(pathname, href)))
    if (longest > length) [best, length] = [entry, longest]
  }
  return best
}

export function currentItem(pathname: string, items: readonly AdminNavItem[]): AdminNavItem | undefined {
  return bestMatch(pathname, items, (item) => [item.href, ...(item.covers ?? [])])
}
