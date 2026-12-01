import Link from 'next/link'
import { Button } from '@/core/ui/button'
import { Input } from '@/core/ui/input'

import { JOBS_COPY } from './copy'
import { Field, Options, SELECT } from './filter-fields'
import { refFilter, type JobFilters } from './filters'

const COPY = JOBS_COPY.filters

const KEPT = ['user', 'pool', 'comp', 'error'] as const

// The template filter is a substring (the user history types one, e.g. 'hotpot'); one that is not
// a whole template id gets its own option, so submitting the bar keeps it instead of dropping it.
function templateEntries(templates: { id: string; name: string }[], current: string | undefined): [string, string][] {
  const entries: [string, string][] = templates.map((t) => [t.id, t.name])
  return current && !templates.some((t) => t.id === current) ? [[current, `包含「${current}」`], ...entries] : entries
}

// A reference number or any 6+ character prefix of the job id (T78).
function RefField({ value, invalid }: { value: string | undefined; invalid: boolean }) {
  return (
    <Field label={COPY.ref}>
      <Input
        name="ref"
        defaultValue={value ?? ''}
        placeholder={COPY.refPlaceholder}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? 'jobs-ref-invalid' : undefined}
      />
    </Field>
  )
}

// Graylum's "table + filter bar", as a plain GET form so the filters live in the URL. Two rows
// of four from md, one row of eight from 2xl (the reference number first: it is what a user
// quotes), two columns on phones.
export function JobsFilters({ filters, templates }: { filters: JobFilters; templates: { id: string; name: string }[] }) {
  const badRef = refFilter(filters).invalid
  return (
    <form action="/admin/jobs" className="grid grid-cols-2 items-end gap-3 md:grid-cols-4 2xl:grid-cols-8">
      {/* Filters this bar has no field for yet (the user history's link sets them): kept on submit. */}
      {KEPT.map((key) => (filters[key] ? <input key={key} type="hidden" name={key} value={filters[key]} /> : null))}
      <RefField value={filters.ref} invalid={badRef} />
      <Field label={COPY.status}>
        <select name="status" defaultValue={filters.status ?? ''} className={SELECT}>
          <Options entries={Object.entries(JOBS_COPY.status)} />
        </select>
      </Field>
      <Field label={COPY.template}>
        <select name="template" defaultValue={filters.template ?? ''} className={SELECT}>
          <Options entries={templateEntries(templates, filters.template)} />
        </select>
      </Field>
      <Field label={COPY.model}>
        <Input name="model" defaultValue={filters.model ?? ''} placeholder={COPY.modelPlaceholder} />
      </Field>
      <Field label={COPY.source}>
        <select name="source" defaultValue={filters.source ?? ''} className={SELECT}>
          <Options entries={Object.entries(JOBS_COPY.sources)} />
        </select>
      </Field>
      <Field label={COPY.from}>
        <Input type="date" name="from" defaultValue={filters.from ?? ''} />
      </Field>
      <Field label={COPY.to}>
        <Input type="date" name="to" defaultValue={filters.to ?? ''} />
      </Field>
      <div className="flex h-9 items-center gap-3">
        <Button type="submit">{COPY.apply}</Button>
        <Link href="/admin/jobs" className="text-sm text-muted-foreground hover:text-foreground">
          {COPY.reset}
        </Link>
      </div>
      {badRef ? (
        <p id="jobs-ref-invalid" role="alert" className="col-span-full text-sm text-destructive">
          {COPY.refInvalid}
        </p>
      ) : null}
      <p className="col-span-full text-xs text-muted-foreground">{COPY.dates}</p>
    </form>
  )
}
