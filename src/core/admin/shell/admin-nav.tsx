'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { cn } from '../../ui/cn'
import { SHELL_COPY } from './copy'
import { navGroups, type AdminNavGroup } from './nav-groups'
import { currentItem, type AdminNavItem } from './nav-items'
import { useOpenGroups } from './use-open-groups'

function Count({ value }: { value: number }) {
  return <span className="ml-auto rounded-full bg-primary px-2 font-mono text-xs leading-5 text-primary-foreground">{value}</span>
}

function NavLinks({ items, active, indent }: { items: readonly AdminNavItem[]; active: AdminNavItem | undefined; indent: boolean }) {
  return (
    <ul className="grid gap-1">
      {items.map((item) => {
        const current = item === active
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={current ? 'page' : undefined}
              className={cn(
                'flex min-h-10 items-center rounded-md pr-3 text-sm font-medium transition-colors',
                indent ? 'pl-5' : 'pl-3',
                current ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {item.label}
              {item.count ? <Count value={item.count} /> : null}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

// A heading is never smaller or dimmer than the items under it (Owner 2026-12-04).
const HEADING = 'flex min-h-10 items-center px-3 text-sm font-semibold text-foreground'
// Every group after the first block is cut off by a hairline and some air.
const SEPARATED = 'mt-3 border-t border-border pt-3'

type GroupProps = { group: AdminNavGroup; first: boolean; active: AdminNavItem | undefined; open: boolean; onToggle: (open: boolean) => void }

// A daily group is a plain labelled list, and so is the group of the page on screen: it cannot be
// folded away from under the admin. Any other folding group is a <details>, so it opens without
// JavaScript too; its heading carries the group's to-dos while it is closed.
function NavGroup({ group, first, active, open, onToggle }: GroupProps) {
  const headed = group.key !== 'workbench'
  const links = <NavLinks items={group.items} active={active} indent={headed} />
  const gap = first ? undefined : SEPARATED
  if (!group.folds || group.current) {
    return (
      <section aria-label={group.label} className={gap}>
        {headed ? <h2 className={HEADING}>{group.label}</h2> : null}
        {links}
      </section>
    )
  }
  return (
    <details open={open} onToggle={(event) => onToggle(event.currentTarget.open)} className={cn('group/nav', gap)}>
      <summary className={cn(HEADING, 'cursor-pointer list-none rounded-md hover:bg-muted [&::-webkit-details-marker]:hidden')}>
        {group.label}
        {!open && group.count ? <Count value={group.count} /> : null}
        <span aria-hidden className={cn('transition-transform group-open/nav:rotate-90', !open && group.count ? 'ml-2' : 'ml-auto')}>
          ▸
        </span>
      </summary>
      {links}
    </details>
  )
}

function NavGroups({ items, pathname }: { items: readonly AdminNavItem[]; pathname: string }) {
  const { open, setOpen } = useOpenGroups()
  const active = currentItem(pathname, items)
  return (
    <div>
      {navGroups(items, pathname).map((group, index) => (
        <NavGroup
          key={group.key}
          first={index === 0}
          group={group}
          active={active}
          open={open.has(group.key)}
          onToggle={(next) => setOpen(group.key, next)}
        />
      ))}
    </div>
  )
}

// Desktop: the left column (DESIGN §7). Graylum's sidebar shape, our tokens.
export function AdminSidebar({ items }: { items: readonly AdminNavItem[] }) {
  const pathname = usePathname()
  return (
    <nav aria-label={SHELL_COPY.navLabel} className="hidden w-52 shrink-0 border-r border-border p-3 md:block">
      <NavGroups items={items} pathname={pathname} />
    </nav>
  )
}

// Phone: the same groups folded into a dropdown under the top bar. Real links, no JS router
// calls; keyed on the path so it closes after each navigation.
export function AdminMobileNav({ items }: { items: readonly AdminNavItem[] }) {
  const pathname = usePathname()
  const current = currentItem(pathname, items)
  return (
    <nav aria-label={SHELL_COPY.navLabel} className="border-b border-border px-4 py-2 md:hidden">
      <details key={pathname} className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md bg-muted px-3 text-sm font-medium">
          <span>{current?.label ?? SHELL_COPY.menu}</span>
          <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-180">
            ▾
          </span>
        </summary>
        <div className="pt-2">
          <NavGroups items={items} pathname={pathname} />
        </div>
      </details>
    </nav>
  )
}
