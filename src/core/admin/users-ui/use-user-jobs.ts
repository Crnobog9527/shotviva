'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import type { JobFilters } from '../jobs/filters'
import type { JobsPage } from '../jobs/repository'
import type { ActionValue } from '../templates/types'

export type UserJobsLoader = (input: { userId: string; filters: JobFilters }) => Promise<ActionValue<JobsPage>>

const FALLBACK = '读取失败，请稍后重试'

const isEmpty = (filters: JobFilters) => Object.values(filters).every((value) => !value)

// The user's 出图记录 in the dialog. Unfiltered first page: the one the dialog's own read brought
// (so opening the dialog costs no extra round trip, and it refreshes with it after an action).
// Any filter or a later page is read through the history action; `refetch` reads it again after
// a compensation. The previous rows stay on screen while the next read runs.
export function useUserJobs(userId: string, initial: JobsPage, load: UserJobsLoader) {
  const loader = useRef(load)
  useEffect(() => {
    loader.current = load
  }, [load])
  const [filters, setFilters] = useState<JobFilters>({})
  const [round, setRound] = useState(0)
  // key: which read the state answers; a read is pending while it differs from the one asked for.
  const [state, setState] = useState<{ key: string; page: JobsPage | null; failed: string | null }>({ key: '', page: null, failed: null })
  const own = !isEmpty(filters)
  const key = JSON.stringify([filters, round])
  useEffect(() => {
    if (!own) return
    let live = true
    loader.current({ userId, filters }).then(
      (result) => {
        if (!live) return
        setState((current) => (result.ok ? { key, page: result.value, failed: null } : { ...current, key, failed: result.message || FALLBACK }))
      },
      () => live && setState((current) => ({ ...current, key, failed: FALLBACK })),
    )
    return () => {
      live = false
    }
  }, [userId, filters, own, key])
  const refetch = useCallback(() => setRound((value) => value + 1), [])
  // Each new filter set starts again from the first page.
  const applyFilters = useCallback((next: JobFilters) => setFilters({ ...next, cursor: undefined }), [])
  const goTo = useCallback((cursor: string | null) => setFilters((current) => ({ ...current, cursor: cursor ?? undefined })), [])
  const page = own ? (state.page ?? initial) : initial
  return { filters, page, pending: own && state.key !== key, failed: own ? state.failed : null, applyFilters, goTo, refetch }
}
