import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { AdminPage } from '@/core/admin/shell'
import { AUDIT_PATH, parseAuditFilters, readAuditPage } from '@/core/admin/audit'
import { AUDIT_COPY, AuditView } from '@/core/admin/audit-ui'
import { listHref, pageCount } from '@/core/admin/ui/data-list'
import { createAdminSupabase, requireAdmin } from '@/core/auth'

// /admin/audit 操作记录 (DESIGN §7.1 §6): admin_audit_log newest first, filtered by time, kind,
// the acting admin and the object, all from the address. requireAdmin() before any read.
export const instant = false

export const metadata: Metadata = { title: AUDIT_COPY.title }

export default async function AdminAuditPage({ searchParams }: PageProps<'/[locale]/admin/audit'>) {
  await requireAdmin()
  const filters = parseAuditFilters(await searchParams)
  const page = await readAuditPage(createAdminSupabase(), filters)
  // A page past the end (an old link, rows filtered away) goes to the last page there is.
  if (page.entries.length === 0 && page.total > 0) {
    redirect(listHref(AUDIT_PATH, filters.query, { page: String(pageCount(page.total, filters.size)) }))
  }
  return (
    <AdminPage title={AUDIT_COPY.title}>
      <AuditView filters={filters} page={page} />
    </AdminPage>
  )
}
