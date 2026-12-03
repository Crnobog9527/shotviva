'use client'

import { useCallback, useSyncExternalStore } from 'react'

import type { AdminNavGroupKey } from './copy'

// Which folding groups the admin left open, kept in this browser only. A comma-separated list
// under one key; storage that is blocked or empty reads as "all closed".
const KEY = 'shotviva.admin.nav.open'
const EVENT = 'shotviva:admin-nav-open'

function read(): string {
  try {
    return window.localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

function subscribe(notify: () => void): () => void {
  window.addEventListener('storage', notify)
  window.addEventListener(EVENT, notify)
  return () => {
    window.removeEventListener('storage', notify)
    window.removeEventListener(EVENT, notify)
  }
}

export function parseOpen(stored: string): ReadonlySet<string> {
  return new Set(stored.split(',').filter(Boolean))
}

export function toggled(stored: string, key: string, open: boolean): string {
  const next = new Set(parseOpen(stored))
  if (open) next.add(key)
  else next.delete(key)
  return [...next].sort().join(',')
}

// The server and the first client render see every folding group closed, so the markup matches;
// the remembered groups open right after hydration.
export function useOpenGroups(): { open: ReadonlySet<string>; setOpen: (key: AdminNavGroupKey, open: boolean) => void } {
  const stored = useSyncExternalStore(subscribe, read, () => '')
  const setOpen = useCallback((key: AdminNavGroupKey, open: boolean) => {
    try {
      window.localStorage.setItem(KEY, toggled(read(), key, open))
    } catch {
      // Blocked storage: the group still opens for this page view through the browser's own toggle.
    }
    window.dispatchEvent(new Event(EVENT))
  }, [])
  return { open: parseOpen(stored), setOpen }
}
