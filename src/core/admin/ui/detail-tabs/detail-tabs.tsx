'use client'

import { useRef, type KeyboardEvent, type ReactNode } from 'react'

import { cn } from '@/core/ui/cn'

import { stepTab } from './tab-param'

export type DetailTab<T extends string> = { id: T; label: string; count?: number }

type TabsProps<T extends string> = {
  tabs: readonly DetailTab<T>[]
  active: T
  onSelect: (tab: T) => void
  // Names the tab list for screen readers, and prefixes the tab and panel ids.
  label: string
  idPrefix: string
  className?: string
}

const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`
const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`

// The tab row of a detail drawer or dialog (DESIGN §7.1 详情): one row that scrolls sideways on a
// phone instead of wrapping, the active tab underlined. Arrow keys, Home and End move between
// tabs (WAI-ARIA tabs pattern, automatic activation). The caller keeps the active tab, usually
// in the address (tab-param.ts).
export function DetailTabs<T extends string>({ tabs, active, onSelect, label, idPrefix, className }: TabsProps<T>) {
  const row = useRef<HTMLDivElement>(null)
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = stepTab(tabs.map((tab) => tab.id), active, event.key)
    if (!next) return
    event.preventDefault()
    onSelect(next)
    row.current?.querySelector<HTMLButtonElement>(`#${CSS.escape(tabId(idPrefix, next))}`)?.focus()
  }
  return (
    <div
      ref={row}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('flex overflow-x-auto overscroll-x-contain border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}
    >
      {tabs.map((tab) => {
        const selected = tab.id === active
        return (
          <button
            key={tab.id}
            id={tabId(idPrefix, tab.id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId(idPrefix, tab.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            className={cn(
              '-mb-px inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm whitespace-nowrap transition-colors',
              selected ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
            {tab.count ? <span className="rounded-full bg-muted px-1.5 font-mono text-[11px] tabular-nums">{tab.count}</span> : null}
          </button>
        )
      })}
    </div>
  )
}

type PanelProps = { id: string; active: boolean; idPrefix: string; className?: string; children: ReactNode }

// One tab's content. Inactive panels stay mounted but hidden, so a filtered list or a half-typed
// form keeps its state when the admin looks at another tab and comes back.
export function DetailTabPanel({ id, active, idPrefix, className, children }: PanelProps) {
  return (
    <div id={panelId(idPrefix, id)} role="tabpanel" aria-labelledby={tabId(idPrefix, id)} hidden={!active} className={className}>
      {children}
    </div>
  )
}
