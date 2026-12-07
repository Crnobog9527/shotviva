'use client'

import { useSyncExternalStore } from 'react'

// The tab the bar was just tapped toward, until the router lands there (2026-12-07). From a
// mainland phone a tab whose App Shell is not in the router cache yet (the first second on a page,
// Create while it waits for the account, an entry gone stale) is a round trip to the functions in
// sfo1 before the URL changes, 1-5 s with nothing on screen moving. The bar marks the tapped tab at
// once and the page area shows that tab's outline (TabPendingOutline) until the page arrives.
//
// A plain module store, not React state: the bar sets it and the page area reads it, two siblings
// in the layout. It holds the tab's href (`/photos`), never a URL with an account's data.

// seq tells one tap from the next, so a tab tapped again waits its own delay (TabPendingOutline).
type Pending = { href: string; seq: number }
let pending: Pending | null = null
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function setTabPending(href: string | null) {
  if ((pending?.href ?? null) === href) return
  pending = href ? { href, seq: ++seq } : null
  emit()
}

const read = () => pending
// Nothing is pending in the server render or while hydrating.
const none = () => null

export function useTabPending(): Pending | null {
  return useSyncExternalStore(subscribe, read, none)
}

// Whether `pathname` (locale-free, as the bar sees it) is at or under the tab `href`.
export const onTab = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`)

// The tapped tab, while the router has not landed on it yet.
export function pendingTab(pending: Pending | null, pathname: string): Pending | null {
  return pending && !onTab(pathname, pending.href) ? pending : null
}
