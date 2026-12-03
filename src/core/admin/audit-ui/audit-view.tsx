import { AUDIT_FILTER_KEYS, AUDIT_PAGE_SIZES, AUDIT_PATH, type AuditFilters } from '../audit/filters'
import type { AuditPage } from '../audit/types'
import { hasFilters, ListEmpty, listHref, Pager } from '../ui/data-list'
import { AuditFilterBar } from './audit-filters'
import { AuditList } from './audit-list'
import { AUDIT_COPY as COPY } from './copy'

// 操作记录 (DESIGN §7.1 §6): the filter bar, the list, the pager. 30 rows a page by default.
export function AuditView({ filters, page }: { filters: AuditFilters; page: AuditPage }) {
  const filtered = hasFilters(filters.query, AUDIT_FILTER_KEYS)
  const clearHref = listHref(AUDIT_PATH, { size: filters.query.size, sort: filters.query.sort })
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{COPY.intro}</p>
      <AuditFilterBar filters={filters} admins={page.admins} />
      {page.entries.length === 0 ? (
        page.objectMissing ? (
          <ListEmpty filtered={false} clearHref={clearHref} title={COPY.objectMissingTitle} body={COPY.objectMissingBody} />
        ) : (
          <ListEmpty filtered={filtered} clearHref={clearHref} title={COPY.emptyTitle} body={COPY.emptyBody} />
        )
      ) : (
        <AuditList entries={page.entries} filters={filters} />
      )}
      {page.total > 0 ? <Pager path={AUDIT_PATH} query={filters.query} page={filters.page} size={filters.size} sizes={AUDIT_PAGE_SIZES} total={page.total} /> : null}
    </div>
  )
}
