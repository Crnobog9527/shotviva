import type { Metadata } from 'next'

import { AdminPage, FOOTER_BADGES_COPY, FooterBadgesEditor, listFooterBadges } from '@/core/admin'
import { createAdminSupabase, requireAdmin } from '@/core/auth'

import { deleteFooterBadgeAction, saveFooterBadgeAction } from './actions'

// Admin-only, request-time page (ARCHITECTURE §10). The admin layout gates it too.
export const instant = false

export const metadata: Metadata = { title: FOOTER_BADGES_COPY.title }

export default async function AdminFooterBadgesPage() {
  await requireAdmin()
  const rows = await listFooterBadges(createAdminSupabase())
  return (
    <AdminPage title={FOOTER_BADGES_COPY.title}>
      <FooterBadgesEditor rows={rows} actions={{ save: saveFooterBadgeAction, remove: deleteFooterBadgeAction }} />
    </AdminPage>
  )
}
