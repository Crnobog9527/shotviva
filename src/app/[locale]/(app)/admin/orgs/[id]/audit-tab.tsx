import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'

import { AUDIT_PAGE_SIZES, parseAuditFilters, readAuditPage } from '@/core/admin/audit'
import { AuditList } from '@/core/admin/audit-ui'
import { ORG_AUDIT_COPY as COPY, orgAuditListQuery, orgAuditPageHref, orgAuditParams, type OrgDetail } from '@/core/admin/orgs'
import { Pager } from '@/core/admin/ui/data-list'

type Search = Record<string, string | string[] | undefined>

// 操作记录 (DESIGN §7.1 §3, §6): this org's rows of admin_audit_log through the 操作记录 page's
// own read (readAuditPage, #1064), filtered by the enterprise number. Who, when, what; read-only.
export async function AuditTab({ db, detail, search }: { db: SupabaseClient; detail: OrgDetail; search: Search }) {
  const { org } = detail
  const filters = parseAuditFilters(orgAuditParams(org.refCode, search))
  const page = await readAuditPage(db, filters)
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 className="font-medium">{COPY.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{COPY.hint}</p>
      </div>
      <Link href={orgAuditPageHref(org.refCode)} className="inline-flex min-h-11 w-fit items-center text-sm text-primary underline-offset-4 hover:underline">{COPY.open} →</Link>
      {page.entries.length === 0 ? <p className="text-sm text-muted-foreground">{COPY.empty}</p> : <AuditList entries={page.entries} filters={filters} />}
      {page.total > 0 ? (
        <Pager path={`/admin/orgs/${org.id}`} query={orgAuditListQuery(filters.page, filters.size, AUDIT_PAGE_SIZES[0])} page={filters.page} size={filters.size} sizes={AUDIT_PAGE_SIZES} total={page.total} />
      ) : null}
    </section>
  )
}
