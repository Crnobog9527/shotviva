import type { Metadata } from 'next'

import { AdminPage, listCheckoutAttempts, UNFINISHED_COPY, UnfinishedView } from '@/core/admin'
import { createAdminSupabase, requireAdmin } from '@/core/auth'

// /admin/orders/unfinished (Owner 2026-12-07): people who opened a Stripe or Waffo checkout and did
// not pay, from admin_checkout_attempts (2053). ?all=1 adds the paid ones; ?c= is the page cursor.
export const instant = false

export const metadata: Metadata = { title: UNFINISHED_COPY.title }

export default async function AdminUnfinishedCheckoutsPage({ searchParams }: PageProps<'/[locale]/admin/orders/unfinished'>) {
  await requireAdmin()
  const params = await searchParams
  const cursor = typeof params.c === 'string' ? params.c : null
  const all = params.all === '1'
  const page = await listCheckoutAttempts(createAdminSupabase(), cursor, all)
  return (
    <AdminPage title={UNFINISHED_COPY.title}>
      <UnfinishedView page={page} cursor={cursor} all={all} />
    </AdminPage>
  )
}
