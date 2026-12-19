import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdminPage } from '@/core/admin'
import { createAdminSupabase, requireAdmin } from '@/core/auth'
import { r2Store } from '@/core/storage'
import { isWishlistEnabled, listAdminRequests, listTemplateOptions } from '@/core/wishlist'
import { ClientMessages, currentLocale } from '@/core/i18n/server'
import { REQUESTS_COPY } from '@/core/wishlist/admin-ui'
import { loadTemplateChoices } from '@/modules/image'
import { site } from '@/site/site.config'
import { ROUTE_MESSAGES } from '../../../client-message-keys'

import { reviewRequestAction } from './actions'
import { RequestsReviewWithPicker } from './requests-review-with-picker'

// Admin-only, request-time page (ARCHITECTURE §10 page 2). The proxy answers non-admins with a
// real 404; requireAdmin() stays the authoritative check. 404 too while the wishlist is
// switched off (§15.6). noindex comes from the (app) layout.
export const instant = false

export const metadata: Metadata = { title: REQUESTS_COPY.title }

export default async function AdminRequestsPage() {
  if (!(await isWishlistEnabled(site))) notFound()
  await requireAdmin()
  const db = createAdminSupabase()
  const [requests, templates, choices] = await Promise.all([
    listAdminRequests({ db, store: r2Store() }),
    listTemplateOptions(db),
    loadTemplateChoices(await currentLocale()),
  ])
  return (
    <ClientMessages keys={ROUTE_MESSAGES.wishReview}>
      <AdminPage title={REQUESTS_COPY.title}>
        <RequestsReviewWithPicker requests={requests} templates={templates} choices={choices} actions={{ review: reviewRequestAction }} />
      </AdminPage>
    </ClientMessages>
  )
}
