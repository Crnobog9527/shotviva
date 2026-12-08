import 'server-only'

import type { z } from 'zod'

import { AppError, OrgPromoLimitError, TierRequiredError, type ErrorCode } from '@/core/errors'

// The slice of a Supabase client these wrappers use. Structural on purpose: callers pass
// their service-role client (T1 owns its construction) and tests can pass a PostgREST
// adapter. Never pass a user-session client: every function below is service_role only.
export type RpcResult = { data: unknown; error: { message: string; code?: string; details?: string } | null }

export type RpcClient = {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<RpcResult>
}

// SQL functions raise these exception messages (supabase/migrations/0023–0026, 0141–0142).
const SQL_ERROR_CODES: Record<string, ErrorCode> = {
  CREDITS_INSUFFICIENT: 'CREDITS_INSUFFICIENT',
  // The member chose a kind of org credits that cannot cover the price (1897); never the other kind.
  POOL_CHOICE_INSUFFICIENT: 'CREDITS_INSUFFICIENT',
  // An org member whose org credits cannot cover the job (1897); their own credits are never used.
  ORG_CREDITS_INSUFFICIENT: 'CREDITS_INSUFFICIENT',
  INVALID_INPUT: 'INVALID_INPUT',
  PROFILE_NOT_FOUND: 'NOT_FOUND',
  JOB_NOT_FOUND: 'NOT_FOUND',
  // An edit's source is not the caller's own succeeded work (T30).
  PARENT_JOB_NOT_FOUND: 'NOT_FOUND',
  TEMPLATE_NOT_FOUND: 'NOT_FOUND',
  TEMPLATE_UNAVAILABLE: 'TEMPLATE_UNAVAILABLE',
  TEMPLATE_QUOTE_CHANGED: 'TEMPLATE_QUOTE_CHANGED',
  PRODUCT_NOT_FOUND: 'NOT_FOUND',
  IDEMPOTENCY_CONFLICT: 'CONFLICT',
  CODE_CHECKOUT_OFFER_CHANGED: 'CODE_CHECKOUT_OFFER_CHANGED',
  DOWNGRADE_NOT_ALLOWED: 'DOWNGRADE_NOT_ALLOWED',
  CATALOG_OFFER_CHANGED: 'CODE_CHECKOUT_OFFER_CHANGED',
  CATALOG_CHANNEL_UNVERIFIED: 'CODE_CHECKOUT_OFFER_CHANGED',
  CODE_CHECKOUT_FLOOR: 'CODE_CHECKOUT_FLOOR',
  JOB_ALREADY_SETTLED: 'CONFLICT',
  // A work still generating cannot be deleted (T41).
  JOB_RUNNING: 'CONFLICT',
  USER_BANNED: 'FORBIDDEN',
  // An admin-only setting saved by someone who is not an admin (T62).
  NOT_ADMIN: 'FORBIDDEN',
  // A free work cannot be made private (ARCHITECTURE §6.2).
  FREE_WORK_PUBLIC: 'FORBIDDEN',
  // A work from a gallery-excluded category (the posters root) is never public (§9 第 7 条).
  WORK_PRIVATE_ONLY: 'FORBIDDEN',
  // 企业作品 (1942): a member cannot delete a work the org paid for.
  ORG_WORK_DELETE_FORBIDDEN: 'FORBIDDEN',
  // Account deletion (1971): an org's primary admin cannot delete their account.
  ORG_OWNER_CANNOT_DELETE_ACCOUNT: 'ACCOUNT_OWNS_ORG',
  // Dispute evidence (T82): an unknown dispute, a Managed Payments one (Stripe answers it), and a
  // second submit of the one submission Stripe allows.
  DISPUTE_NOT_FOUND: 'NOT_FOUND',
  DISPUTE_NOT_OURS: 'FORBIDDEN',
  DISPUTE_ALREADY_SUBMITTED: 'CONFLICT',
  // T71: the admin's clawback names a payment that does not exist.
  PAYMENT_NOT_FOUND: 'NOT_FOUND',
  // Admin test runs (T85): the day's budget is spent; an edit's parent or a photo is gone.
  TEST_BUDGET_EXCEEDED: 'TEST_BUDGET_EXCEEDED',
  TEST_RUN_NOT_FOUND: 'NOT_FOUND',
  TEST_PHOTO_NOT_FOUND: 'NOT_FOUND',
  // T87: a cover translation can only be its target language's "after".
  TRANSLATE_TARGET_ONLY: 'INVALID_INPUT',
  // 拍照识别 (1523): over the hourly limit; no price saved yet (the feature is off).
  RATE_LIMITED: 'RATE_LIMITED',
  PRICE_UNSET: 'NOT_FOUND',
  // The vessel library (1563): an admin edit or delete of a vessel that is gone.
  DISHWARE_NOT_FOUND: 'NOT_FOUND',
  // Enterprise orgs (1626–1628, ARCHITECTURE §6.5). The message keeps the exact reason.
  NOT_ORG_OWNER: 'FORBIDDEN',
  ORG_SUSPENDED: 'FORBIDDEN',
  ORG_OWNER_CANNOT_LEAVE: 'FORBIDDEN',
  // The monthly report (1670–1671): the caller is neither the org's owner nor one of its members.
  NOT_ORG_MEMBER: 'FORBIDDEN',
  ORG_NOT_FOUND: 'NOT_FOUND',
  ORG_PACKAGE_NOT_FOUND: 'NOT_FOUND',
  ORG_MEMBER_NOT_FOUND: 'NOT_FOUND',
  ORG_INVITE_INVALID: 'NOT_FOUND',
  ORG_MEMBER_EXISTS: 'CONFLICT',
  ORG_CHANGED: 'CONFLICT',
  ORG_POOL_INSUFFICIENT: 'CONFLICT',
  ORG_LIMIT_ABOVE_CAP: 'INVALID_INPUT',
  // Enterprise affiliate (1642–1643): personal and org affiliate accounts exclude each other.
  ORG_PERSONAL_AFFILIATE: 'CONFLICT',
  ORG_PERSONAL_AFFILIATE_UNSETTLED: 'CONFLICT',
  AFFILIATE_ORG_MEMBER: 'FORBIDDEN',
  // 更换主管理员 (1930, 1990): the new owner's affiliate row is not an empty personal one, the
  // org's account is not its owner's, or a payment/binding holds the org's rows right now.
  ORG_NEW_OWNER_AFFILIATE: 'CONFLICT',
  ORG_NEW_OWNER_AFFILIATE_HISTORY: 'CONFLICT',
  ORG_AFFILIATE_MISMATCH: 'CONFLICT',
  ORG_BUSY: 'CONFLICT',
}

export function toRpcError(fn: string, error: { message: string; code?: string; details?: string }): AppError {
  // A member's monthly cap on the shared promotion pool (2056); the detail is what is left of it.
  if (error.message === 'ORG_PROMO_LIMIT') return new OrgPromoLimitError(Math.max(0, Number.parseInt(error.details ?? '', 10) || 0))
  if (error.message === 'BATCH_MAX_REQUIRED') return new TierRequiredError('max', 'Multiple templates require Max')
  if (/^CATALOG_(?:CODE|COST)_FLOOR(?:$|:)/.test(error.message)) return new AppError('CODE_CHECKOUT_FLOOR', 'Checkout price is below the current floor', { cause: error })
  const code = SQL_ERROR_CODES[error.message]
  if (code === 'TEMPLATE_UNAVAILABLE') return new AppError(code, 'This template is temporarily unavailable. Please try again later.')
  if (code === 'TEMPLATE_QUOTE_CHANGED') return new AppError(code, 'Refresh the template price before generating.')
  if (code) return new AppError(code, error.message, { cause: error })
  return new AppError('INTERNAL', `rpc ${fn} failed`, { cause: error })
}

export async function callRpc<T>(
  client: RpcClient,
  fn: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args)
  if (error) throw toRpcError(fn, error)
  const parsed = schema.safeParse(data)
  if (!parsed.success) {
    throw new AppError('INTERNAL', `rpc ${fn} returned an unexpected shape`, { cause: parsed.error })
  }
  return parsed.data
}
