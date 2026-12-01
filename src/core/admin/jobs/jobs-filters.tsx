import Link from 'next/link'

import { Button } from '@/core/ui/button'
import { Input } from '@/core/ui/input'

import { BOARD_COPY } from './board-copy'
import { JOBS_COPY } from './copy'
import { COMP_OPTIONS, Field, Options, POOL_OPTIONS, SELECT, STATUS_OPTIONS } from './filter-fields'
import { filtersHref, refFilter, type JobFilters } from './filters'

const COPY = JOBS_COPY.filters

type Props = { filters: JobFilters; templates: { id: string; name: string }[]; userNote: string | null }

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

// The most asked-for views, one click each; they replace the current filters.
const QUICK: [keyof typeof BOARD_COPY.quick, JobFilters][] = [
  ['all', {}],
  ['failed', { status: 'failed' }],
  ['succeeded', { status: 'succeeded', comp: 'no' }],
  ['compensated', { comp: 'yes' }],
]

function QuickLinks({ filters }: { filters: JobFilters }) {
  const current = filtersHref({ ...filters, cursor: undefined }, null)
  return (
    <nav className="flex flex-wrap gap-2 text-sm">
      {QUICK.map(([key, quick]) => {
        const href = filtersHref(quick, null)
        const active = href === current
        return (
          <Link key={key} href={href} aria-current={active ? 'page' : undefined} className={active ? 'rounded-full bg-primary/15 px-3 py-1 text-primary' : 'rounded-full border border-border px-3 py-1 text-muted-foreground hover:text-foreground'}>
            {BOARD_COPY.quick[key]}
          </Link>
        )
      })}
    </nav>
  )
}

// A plain GET form, so the filters live in the URL. Who and which job first (what a 客诉 quotes),
// then what the job was, then dates. Six a row on a wide screen, two on phones.
export function JobsFilters({ filters, templates, userNote }: Props) {
  const badRef = refFilter(filters).invalid
  const v = (key: keyof JobFilters) => filters[key] ?? ''
  return (
    <div className="grid gap-3">
      <QuickLinks filters={filters} />
      <form action="/admin/jobs" className="grid grid-cols-2 items-end gap-3 md:grid-cols-4 xl:grid-cols-6">
        <RefField value={filters.ref} invalid={badRef} />
        <Field label={BOARD_COPY.user}>
          <Input name="user" defaultValue={v('user')} placeholder={BOARD_COPY.userPlaceholder} autoComplete="off" spellCheck={false} />
        </Field>
        <Field label={COPY.status}>
          <select name="status" defaultValue={v('status')} className={SELECT}>
            <Options entries={STATUS_OPTIONS} />
          </select>
        </Field>
        <Field label={COPY.templateText}>
          <Input name="template" list="jobs-templates" defaultValue={v('template')} placeholder={COPY.templatePlaceholder} autoComplete="off" />
          <datalist id="jobs-templates">
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </datalist>
        </Field>
        <Field label={COPY.model}>
          <Input name="model" defaultValue={v('model')} placeholder={COPY.modelPlaceholder} autoComplete="off" />
        </Field>
        <Field label={COPY.error}>
          <Input name="error" defaultValue={v('error')} placeholder={COPY.errorPlaceholder} autoComplete="off" />
        </Field>
        <Field label={COPY.pool}>
          <select name="pool" defaultValue={v('pool')} className={SELECT}>
            <Options entries={POOL_OPTIONS} />
          </select>
        </Field>
        <Field label={COPY.comp}>
          <select name="comp" defaultValue={v('comp')} className={SELECT}>
            <Options entries={COMP_OPTIONS} />
          </select>
        </Field>
        <Field label={COPY.source}>
          <select name="source" defaultValue={v('source')} className={SELECT}>
            <Options entries={Object.entries(JOBS_COPY.sources)} />
          </select>
        </Field>
        <Field label={COPY.from}>
          <Input type="date" name="from" defaultValue={v('from')} />
        </Field>
        <Field label={COPY.to}>
          <Input type="date" name="to" defaultValue={v('to')} />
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
        {userNote ? (
          <p role="status" className="col-span-full text-sm text-amber-700 dark:text-amber-400">
            {userNote}
          </p>
        ) : null}
        <p className="col-span-full text-xs text-muted-foreground">{COPY.dates}</p>
      </form>
    </div>
  )
}
