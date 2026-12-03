'use client'

import { DATA_LIST_COPY as COPY } from './copy'

export const SELECT_CLASS = 'h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-base md:text-sm dark:bg-input/30'

export type SelectOption = { value: string; label: string }
export type SelectGroup = { label: string; options: readonly SelectOption[] }

type Props = { name: string; value: string | undefined; options?: readonly SelectOption[]; groups?: readonly SelectGroup[]; anyLabel?: string }

// A filter dropdown inside FilterBar: choosing submits the bar at once (no extra 筛选 click). The
// first option is 「全部」, which drops the key from the address.
export function FilterSelect({ name, value, options = [], groups = [], anyLabel = COPY.any }: Props) {
  return (
    <select name={name} defaultValue={value ?? ''} className={SELECT_CLASS} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
      <option value="">{anyLabel}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
      {groups.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
