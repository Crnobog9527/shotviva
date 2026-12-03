'use client'

import { cn } from '@/core/ui/cn'

import { isPlainClick } from '../users-ui/dialog-url'
import { SEARCH_COPY as COPY } from './copy'
import type { SearchHit } from './results'
import type { SearchState } from './use-admin-search'

type Props = { id: string; state: SearchState; active: number; onOpen: (hit: SearchHit) => void; onHover: (index: number) => void }

// The dropdown under the box: hits grouped by kind, the active one highlighted. Each hit is a
// real link (a new tab or a copy works); a plain click is handled by onOpen.
export function SearchResults({ id, state, active, onOpen, onHover }: Props) {
  if (state.status === 'idle') return null
  const message = statusLine(state)
  // Where each group's hits start in the shown order (the arrow keys' index).
  const starts = state.groups.map((_, i) => state.groups.slice(0, i).reduce((sum, group) => sum + group.hits.length, 0))
  return (
    <div className="absolute inset-x-0 top-full z-50 mt-1 max-h-[70dvh] overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg md:min-w-96">
      {message ? <p className="px-3 py-2 text-sm text-muted-foreground" role="status">{message}</p> : null}
      {state.groups.length > 0 ? (
        <ul id={id} role="listbox" aria-label={COPY.label} className="grid gap-1">
          {state.groups.map((group, g) => (
            <li key={group.kind} role="presentation">
              <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
              <ul role="group" aria-label={group.label}>
                {group.hits.map((hit, h) => {
                  const mine = (starts[g] ?? 0) + h
                  return (
                    <li key={hit.key} role="option" id={`${id}-${mine}`} aria-selected={mine === active}>
                      <a
                        href={hit.href}
                        onMouseEnter={() => onHover(mine)}
                        onClick={(event) => {
                          if (!isPlainClick(event)) return
                          event.preventDefault()
                          onOpen(hit)
                        }}
                        className={cn('flex min-h-11 items-center gap-3 rounded-md px-3 text-sm md:min-h-9', mine === active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60')}
                      >
                        <span className="min-w-0 truncate">{hit.label}</span>
                        {hit.hint ? <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{hit.hint}</span> : null}
                      </a>
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
      ) : null}
      {state.groups.length > 0 ? <p className="hidden px-3 pt-1 pb-2 text-xs text-muted-foreground md:block">{COPY.hint}</p> : null}
    </div>
  )
}

function statusLine(state: SearchState): string | null {
  if (state.status === 'short') return COPY.short
  if (state.status === 'failed') return COPY.failed
  if (state.status === 'loading' && state.groups.length === 0) return COPY.loading
  if (state.status === 'done' && state.groups.length === 0) return COPY.none
  return null
}
