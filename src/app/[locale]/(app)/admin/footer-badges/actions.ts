'use server'

import { refresh, updateTag } from 'next/cache'

import { deleteFooterBadge, runAdminQuery, saveFooterBadge, type ActionValue } from '@/core/admin'
import { createAdminSupabase, requireAdmin } from '@/core/auth'
import { FOOTER_BADGES_CACHE_TAG } from '@/core/footer-badges'
import { warmPublicPagesSoon } from '@/app/warm-public-pages'

// Server actions are public endpoints, so each one re-checks the admin role itself. Every
// change expires the footer cache at once, so the badges change without a deploy.
function badgesChanged() {
  updateTag(FOOTER_BADGES_CACHE_TAG)
  warmPublicPagesSoon()
  refresh()
}

export async function saveFooterBadgeAction(input: unknown): Promise<ActionValue<string>> {
  const admin = await requireAdmin()
  return runAdminQuery(async () => {
    const id = await saveFooterBadge(createAdminSupabase(), admin.id, input)
    badgesChanged()
    return id
  })
}

export async function deleteFooterBadgeAction(input: { id: string }): Promise<ActionValue<null>> {
  await requireAdmin()
  return runAdminQuery(async () => {
    await deleteFooterBadge(createAdminSupabase(), input)
    badgesChanged()
    return null
  })
}
