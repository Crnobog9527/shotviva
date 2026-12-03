import type { StatusTone } from '../ui/status-badge'

// 佣金与结算 on the org detail: how a commission or statement row is labelled and coloured, and
// where it is acted on today (联盟营销, filtered to the org's account). Client-safe.

const COMMISSION: Record<string, [string, StatusTone]> = {
  pending: ['待确认', 'todo'],
  confirmed: ['已确认', 'ok'],
  on_hold: ['已冻结', 'bad'],
  void: ['已作废', 'idle'],
  paid: ['已付款', 'ok'],
}
const PAYOUT: Record<string, [string, StatusTone]> = {
  due: ['待付款', 'todo'],
  held: ['暂缓', 'bad'],
  paid: ['已付款', 'ok'],
  void: ['已作废', 'idle'],
}

export function commissionState(status: string): { label: string; tone: StatusTone } {
  const [label, tone] = COMMISSION[status] ?? [status, 'idle']
  return { label, tone }
}

export function payoutState(status: string): { label: string; tone: StatusTone } {
  const [label, tone] = PAYOUT[status] ?? [status, 'idle']
  return { label, tone }
}

/** USD cents as dollars, the way the affiliate pages show them. */
export function usd(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100)
}

/** CNY fen as yuan, for an enterprise statement paid in RMB. */
export function cny(fen: number): string {
  return `¥${(fen / 100).toFixed(2)}`
}

const AFFILIATES = '/admin/affiliates'

/** The affiliate commissions tab filtered to this account (放行 / 作废 happen there). */
export function commissionsHref(account: string): string {
  return `${AFFILIATES}?${new URLSearchParams({ tab: 'commissions', affiliate: account })}`
}

/**
 * The enterprise statements list (企业客户 › 企业结算单) narrowed to this account, where 标记已付 /
 * 暂缓 / 作废 happen. Not the affiliate page's 结算单 tab: that one lists personal members only.
 */
export function payoutsHref(account: string): string {
  return `/admin/orgs?${new URLSearchParams({ tab: 'payouts', affiliate: account })}`
}
