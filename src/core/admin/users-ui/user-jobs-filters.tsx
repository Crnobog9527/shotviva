'use client'

import type { FormEvent } from 'react'

import { Button } from '@/core/ui/button'
import { Input } from '@/core/ui/input'

import { JOBS_COPY } from '../jobs/copy'
import { COMP_OPTIONS, Field, Options, POOL_OPTIONS, SELECT, STATUS_OPTIONS } from '../jobs/filter-fields'
import { jobFiltersSchema, type JobFilters } from '../jobs/filters'

const COPY = JOBS_COPY.filters

type Props = { filters: JobFilters; pending: boolean; onApply: (filters: JobFilters) => void }

function read(form: HTMLFormElement): JobFilters {
  const entries = [...new FormData(form).entries()].filter(([, value]) => typeof value === 'string' && value !== '')
  return jobFiltersSchema.parse(Object.fromEntries(entries))
}

// The user detail's history filters: the same fields as 出图记录 minus user and source. Keyed by
// the applied filters, so 清除 resets the inputs too. Four a row on a computer, two on a phone.
export function UserJobsFilters({ filters, pending, onApply }: Props) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onApply(read(event.currentTarget))
  }
  return (
    <form key={JSON.stringify({ ...filters, cursor: undefined })} onSubmit={submit} className="grid grid-cols-2 items-end gap-3 md:grid-cols-4">
      <Field label={COPY.status}>
        <select name="status" defaultValue={filters.status ?? ''} className={SELECT}>
          <Options entries={STATUS_OPTIONS} />
        </select>
      </Field>
      <Field label={COPY.pool}>
        <select name="pool" defaultValue={filters.pool ?? ''} className={SELECT}>
          <Options entries={POOL_OPTIONS} />
        </select>
      </Field>
      <Field label={COPY.comp}>
        <select name="comp" defaultValue={filters.comp ?? ''} className={SELECT}>
          <Options entries={COMP_OPTIONS} />
        </select>
      </Field>
      <Field label={COPY.templateText}>
        <Input name="template" defaultValue={filters.template ?? ''} placeholder={COPY.templatePlaceholder} autoComplete="off" />
      </Field>
      <Field label={COPY.model}>
        <Input name="model" defaultValue={filters.model ?? ''} placeholder={COPY.modelPlaceholder} autoComplete="off" />
      </Field>
      <Field label={COPY.error}>
        <Input name="error" defaultValue={filters.error ?? ''} placeholder={COPY.errorPlaceholder} autoComplete="off" />
      </Field>
      <Field label={COPY.from}>
        <Input type="date" name="from" defaultValue={filters.from ?? ''} />
      </Field>
      <Field label={COPY.to}>
        <Input type="date" name="to" defaultValue={filters.to ?? ''} />
      </Field>
      <div className="col-span-full flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {COPY.apply}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => onApply({})}>
          {COPY.reset}
        </Button>
        <span className="text-xs text-muted-foreground">{COPY.dates}</span>
      </div>
    </form>
  )
}
