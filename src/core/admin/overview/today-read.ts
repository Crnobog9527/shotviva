import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { cache } from 'react'
import { z } from 'zod'

import { pendingPromoCount } from '@/core/affiliate/admin'
import { isAffiliateEnabled } from '@/core/affiliate/feature'
import { pendingReviewCount } from '@/core/admin/gallery-review'
import { callRpc, type RpcClient } from '@/core/billing'
import { disputeRowSchema } from '@/core/billing/stripe'
import { createAdminSupabase } from '@/core/auth'
import { newInquiryCount } from '@/core/inquiries'
import { logger } from '@/core/logger'

import type { TodayCounts } from './today'
import { loadTodoCounts, type TodoCounts } from './todo'

// Every count behind band ①, each read on its own: a failed one becomes null (shown as unknown)
// and never takes the others down.
async function safe<T>(name: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch (error) {
    logger.warn('admin.today.read.failed', { name, error })
    return null
  }
}

/**
 * Disputes we still have to answer: ours to answer, not submitted, deadline not past; plus the
 * soonest deadline. payment_disputes is not readable directly, so this reads the newest page of
 * admin_list_disputes (the same read as /admin/disputes). A dispute due soon was opened recently.
 */
async function disputesToAnswer(db: SupabaseClient, now: Date): Promise<{ count: number; nearest: string | null }> {
  const rows = await callRpc(db as RpcClient, 'admin_list_disputes', { p_cursor_at: null, p_cursor_id: null, p_limit: 100 }, z.array(disputeRowSchema))
  const due = rows
    .filter((row) => row.responder === 'shotviva' && !row.submitted_at && row.due_by && row.due_by.getTime() >= now.getTime())
    .map((row) => row.due_by as Date)
    .sort((x, y) => x.getTime() - y.getTime())
  return { count: due.length, nearest: due[0]?.toISOString() ?? null }
}

/** Commission payout sheets approved and waiting for the money to be sent (status 'due'). */
async function duePayouts(db: SupabaseClient): Promise<number> {
  const { count, error } = await db.from('affiliate_payouts').select('id', { count: 'exact' }).eq('status', 'due').limit(1)
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** admin_todo_counts once per request: band ① takes its to-dos from it, band ② its status items. */
export const readTodo = cache((): Promise<TodoCounts | null> => safe('todo', () => loadTodoCounts(createAdminSupabase())))

/** Which optional features are on; the site decides (core cannot read the site config). */
export type TodayFlags = { wishlist: boolean; gallery: boolean }

/** A read that only applies when its feature is on: undefined (not applicable) when off. */
function whenOn<T>(on: boolean, name: string, read: () => Promise<T>): Promise<T | null | undefined> {
  return on ? safe(name, read) : Promise.resolve(undefined)
}

export async function loadTodayCounts(db: SupabaseClient, flags: TodayFlags): Promise<TodayCounts> {
  const now = new Date()
  const affiliate = await isAffiliateEnabled()
  const [todo, promo, inquiries, disputes, payouts, review] = await Promise.all([
    readTodo(),
    whenOn(affiliate, 'promo', () => pendingPromoCount(db, now)),
    safe('inquiries', () => newInquiryCount(db)),
    safe('disputes', () => disputesToAnswer(db, now)),
    whenOn(affiliate, 'payouts', () => duePayouts(db)),
    whenOn(flags.gallery, 'gallery', () => pendingReviewCount(db)),
  ])
  // A failed admin_todo_counts leaves its items unknown (null) rather than hiding them.
  const fromTodo = (pick: (t: TodoCounts) => number | undefined) => (todo ? pick(todo) : null)
  return {
    promoSheets: promo,
    openTickets: fromTodo((t) => t.openTickets),
    overdueTickets: fromTodo((t) => t.overdueTickets),
    newInquiries: inquiries,
    disputesToAnswer: disputes ? disputes.count : null,
    nearestDisputeDue: disputes?.nearest ?? null,
    stuckJobs: fromTodo((t) => t.stuckJobs),
    duePayouts: payouts,
    pendingRequests: flags.wishlist ? fromTodo((t) => t.pendingRequests) : undefined,
    pendingGallery: review,
    paymentIssues: fromTodo((t) => t.paymentIssues),
    disputeLinkIssues: fromTodo((t) => t.unresolvedDisputeLinks),
  }
}
