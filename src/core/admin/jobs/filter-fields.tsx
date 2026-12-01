import type { ReactNode } from 'react'

import { JOBS_COPY } from './copy'

// Pieces shared by the 出图记录 filter bar and the user detail's history filters.

// w-full + min-w-0: a native select is as wide as its longest option unless told to fill its
// grid cell, which is how the template names ran under the model field (T78).
export const SELECT = 'h-9 w-full min-w-0 truncate rounded-md border border-input bg-transparent px-3 text-base md:text-sm dark:bg-input/30'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  )
}

export function Options({ entries }: { entries: readonly (readonly [string, string])[] }) {
  return (
    <>
      <option value="">{JOBS_COPY.filters.any}</option>
      {entries.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  )
}

export const POOL_OPTIONS = Object.entries(JOBS_COPY.pools)
export const COMP_OPTIONS = Object.entries(JOBS_COPY.filters.compOptions)
export const STATUS_OPTIONS = Object.entries(JOBS_COPY.status)
