'use client'

import { useEffect, useRef, useState } from 'react'

import { adminSearchAction } from './actions'
import { searchable, type SearchGroup } from './results'

const DEBOUNCE_MS = 250

export type SearchState = { status: 'idle' | 'short' | 'loading' | 'done' | 'failed'; groups: SearchGroup[] }

type Answer = { q: string; groups: SearchGroup[]; failed: boolean }

// Searches as the admin types: waits DEBOUNCE_MS after the last key, never below the minimum
// length, and drops answers to a query that has since changed. While a new answer is on its way
// the previous hits stay up, so the list does not flicker on every key.
export function useAdminSearch(query: string): SearchState {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const latest = useRef<string | null>(null)
  useEffect(() => {
    const q = searchable(query)
    latest.current = q
    if (!q) return
    const timer = setTimeout(() => {
      const settle = (next: Answer) => latest.current === q && setAnswer(next)
      adminSearchAction(q).then(
        (groups) => settle({ q, groups, failed: false }),
        () => settle({ q, groups: [], failed: true }),
      )
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])
  const q = searchable(query)
  if (!q) return { status: query.trim() ? 'short' : 'idle', groups: [] }
  if (answer?.q === q) return { status: answer.failed ? 'failed' : 'done', groups: answer.groups }
  return { status: 'loading', groups: answer?.groups ?? [] }
}

const TYPING = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/** Calls `onSlash` when `/` is pressed outside a text field (the search shortcut). */
export function useSlashShortcut(onSlash: () => void) {
  const handler = useRef(onSlash)
  useEffect(() => {
    handler.current = onSlash
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
      const target = event.target as HTMLElement | null
      if (target && (TYPING.has(target.tagName) || target.isContentEditable)) return
      event.preventDefault()
      handler.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}
