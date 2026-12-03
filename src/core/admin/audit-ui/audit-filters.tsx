import { Input } from '@/core/ui/input'

import { AUDIT_KINDS, KIND_LABELS } from '../audit/catalog'
import { AUDIT_FILTER_KEYS, AUDIT_PATH, type AuditFilters } from '../audit/filters'
import type { AuditAdmin } from '../audit/types'
import { FilterBar, FilterField, FilterSelect } from '../ui/data-list'
import { AUDIT_COPY } from './copy'

const COPY = AUDIT_COPY.filters
const KIND_OPTIONS = AUDIT_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] }))

// 对象 search, 动作类型, 操作人 and a Beijing date range, all in the address.
export function AuditFilterBar({ filters, admins }: { filters: AuditFilters; admins: readonly AuditAdmin[] }) {
  return (
    <FilterBar path={AUDIT_PATH} query={filters.query} filterKeys={AUDIT_FILTER_KEYS} search={{ name: 'q', label: COPY.object, placeholder: COPY.objectPlaceholder }}>
      <FilterField label={COPY.kind}>
        <FilterSelect name="kind" value={filters.kind} options={KIND_OPTIONS} />
      </FilterField>
      <FilterField label={COPY.actor}>
        <FilterSelect name="actor" value={filters.actor} options={admins.map((admin) => ({ value: admin.id, label: admin.label }))} />
      </FilterField>
      <FilterField label={COPY.from} className="flex-[1_1_9rem]">
        <Input type="date" name="from" defaultValue={filters.from ?? ''} className="text-base md:text-sm" />
      </FilterField>
      <FilterField label={COPY.to} className="flex-[1_1_9rem]">
        <Input type="date" name="to" defaultValue={filters.to ?? ''} className="text-base md:text-sm" />
      </FilterField>
    </FilterBar>
  )
}
