import { Suspense } from 'react'

import { pendingPromoCount } from '@/core/affiliate/admin'
import { isAffiliateEnabled } from '@/core/affiliate/feature'
import { AdminShell, adminNavItems, LabelSaverProvider, UserDialogHost } from '@/core/admin'
import { createAdminSupabase, requireAdmin } from '@/core/auth'
import { pendingReviewCount } from '@/core/admin/gallery-review'
import { serverEnv } from '@/core/env'
import { siteHasGallery } from '@/core/gallery'
import { newInquiryCount } from '@/core/inquiries'
import { logger } from '@/core/logger'
import { openTicketCount } from '@/core/support'
import { isWishlistEnabled } from '@/core/wishlist'
import { site } from '@/site/site.config'

import { compensateJobAction, listUserJobsAction, viewWorkAction } from './jobs/actions'
import { adjustCreditsAction, banUserAction, bindPartnerAction, searchPartnersAction, setUserLabelAction, unbanUserAction, userDetailAction } from './users/actions'

// One admin gate for every /admin/* route (T23). The proxy already answers non-admins with a
// 404 before rendering. A layout does not stop its pages from rendering and is not re-run on
// client navigation (Next "Layouts and auth checks"), so pages and server actions still call
// requireAdmin() too; it is cached per request, so that costs no extra round trip.
export const instant = false

// The open-ticket count beside 「工单」: one exact count on the open partial index. A failed read
// only hides the number.
async function ticketCount(): Promise<number> {
  try {
    return await openTicketCount(createAdminSupabase())
  } catch (error) {
    logger.warn('admin.tickets.count.failed', { error })
    return 0
  }
}

// The new-inquiry count beside 「企业咨询」 (T86), the same way.
async function inquiryCount(): Promise<number> {
  try {
    return await newInquiryCount(createAdminSupabase())
  } catch (error) {
    logger.warn('admin.inquiries.count.failed', { error })
    return 0
  }
}

// Public works waiting for a person beside 「创作库审核」 (T108), the same way.
async function galleryCount(): Promise<number> {
  if (!siteHasGallery(site)) return 0
  try {
    return await pendingReviewCount(createAdminSupabase())
  } catch (error) {
    logger.warn('admin.gallery.count.failed', { error })
    return 0
  }
}

// Promotion grant sheets waiting for a confirm beside 「企业客户」, where they are confirmed
// (ARCHITECTURE §6.5; under 联盟营销 until 2026-12-03), the same way.
async function promoCount(): Promise<number> {
  try {
    return await pendingPromoCount(createAdminSupabase())
  } catch (error) {
    logger.warn('admin.promo.count.failed', { error })
    return 0
  }
}

// The user detail dialog (T77) opens over whichever admin page has ?user=<id>.
const userDialogActions = {
  load: userDetailAction,
  user: { adjust: adjustCreditsAction, ban: banUserAction, unban: unbanUserAction, bind: bindPartnerAction, searchPartners: searchPartnersAction },
  jobs: { view: viewWorkAction, compensate: compensateJobAction },
  history: listUserJobsAction,
}

export default async function AdminLayout({ children }: LayoutProps<'/[locale]/admin'>) {
  const admin = await requireAdmin()
  const [tickets, inquiries, gallery, wishlist, affiliate, promo] = await Promise.all([
    ticketCount(), inquiryCount(), galleryCount(), isWishlistEnabled(site), isAffiliateEnabled(), promoCount(),
  ])
  const flags = { wishlist, affiliate, gallery: siteHasGallery(site) }
  // No sheet can be confirmed while the program is off, so the number goes with it.
  const orgs = affiliate ? promo : 0
  return (
    <AdminShell items={adminNavItems(flags, { tickets, inquiries, gallery, orgs })} email={admin.email}>
      {/* The admin's note on a person, editable wherever a person is shown (Owner 2026-12-08). */}
      <LabelSaverProvider save={setUserLabelAction}>
        {children}
        <Suspense fallback={null}>
          <UserDialogHost actions={userDialogActions} stripeLive={serverEnv().VERCEL_ENV === 'production'} />
        </Suspense>
      </LabelSaverProvider>
    </AdminShell>
  )
}
