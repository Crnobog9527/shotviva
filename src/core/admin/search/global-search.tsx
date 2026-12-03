'use client'

import { Search, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, type KeyboardEvent } from 'react'

import { Input } from '@/core/ui/input'
import { cn } from '@/core/ui/cn'

import { browserHistory, openUser } from '../users-ui/dialog-history'
import { SEARCH_COPY as COPY } from './copy'
import { flatHits, type SearchHit } from './results'
import { SearchResults } from './search-results'
import { useAdminSearch, useSlashShortcut } from './use-admin-search'

// The top bar's one search box (DESIGN §7.1 §1), shortcut `/`. From md up it sits in the bar; on a
// phone it is an icon that opens a full-width box over the bar. A user hit opens the detail
// dialog over the current page; every other hit goes to its page.
export function GlobalSearch() {
  const router = useRouter()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [active, setActive] = useState(0)
  const state = useAdminSearch(query)
  const hits = flatHits(state.groups)

  const focus = () => {
    setPhoneOpen(true)
    requestAnimationFrame(() => input.current?.focus())
  }
  useSlashShortcut(focus)

  const close = () => {
    setQuery('')
    setActive(0)
    setPhoneOpen(false)
    input.current?.blur()
  }
  const openHit = (hit: SearchHit) => {
    close()
    if (hit.userId) openUser(browserHistory, hit.userId)
    else router.push(hit.href)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') return close()
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      if (hits.length > 0) setActive((current) => (current + step + hits.length) % hits.length)
      return
    }
    if (event.key === 'Enter' && hits.length > 0) {
      event.preventDefault()
      openHit(hits[Math.min(active, hits.length - 1)]!)
    }
  }

  return (
    <>
      <button type="button" onClick={focus} aria-label={COPY.open} className="ml-auto inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent md:hidden">
        <Search className="size-5" aria-hidden="true" />
      </button>
      <div
        role="search"
        className={cn(
          phoneOpen ? 'fixed inset-x-0 top-0 z-50 flex items-center gap-2 border-b border-border bg-background p-3' : 'hidden',
          'md:static md:z-auto md:ml-4 md:flex md:w-80 md:border-0 md:bg-transparent md:p-0 lg:w-96',
        )}
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            ref={input}
            type="search"
            role="combobox"
            aria-label={COPY.label}
            aria-expanded={focused && state.status !== 'idle'}
            aria-controls={id}
            aria-activedescendant={hits.length > 0 && focused ? `${id}-${Math.min(active, hits.length - 1)}` : undefined}
            aria-keyshortcuts="/"
            autoComplete="off"
            value={query}
            placeholder={COPY.placeholder}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onFocus={() => setFocused(true)}
            // A click on a hit lands before the box loses focus, so the list can close after it.
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            onKeyDown={onKeyDown}
            className="h-11 pr-9 pl-9 text-base md:h-9 md:text-sm"
          />
          {query ? null : <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-border px-1.5 font-mono text-xs text-muted-foreground md:block">{COPY.shortcut}</kbd>}
          {focused || phoneOpen ? <SearchResults id={id} state={state} active={active} onOpen={openHit} onHover={setActive} /> : null}
        </div>
        {phoneOpen ? (
          <button type="button" onClick={close} aria-label={COPY.close} className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent md:hidden">
            <X className="size-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </>
  )
}
