import { jobRef } from '@/core/jobs/ref'

import { actionDef } from './catalog'

// What a row is about, and where in the admin it lives (DESIGN §7.1 §6: a link to the object).
// People and orgs are shown by email or name, never a raw id; their labels come from one batched
// read per kind (reads.ts). Everything else has a fixed label and a link.

export type ObjectRef =
  | { type: 'user' | 'org' | 'template' | 'series' | 'seriesSlug'; id: string }
  | { type: 'fixed'; label: string; href: string | null }

const UUID_ONLY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_ONLY.test(value)

const SETTINGS: Record<string, string> = {
  code_invite_rewards: '邀请奖励设置',
  settings: '联盟设置',
  payment_fee_settings: '收款手续费设置',
  partner_resolution: '企业出图默认分辨率',
  gallery_enabled: '创作库开关',
  gallery_auto_approve: '创作库自动通过',
}

function settingLabel(target: string): string {
  if (SETTINGS[target]) return SETTINGS[target]
  if (target.startsWith('fee_rule:')) return '联盟手续费规则'
  if (target.startsWith('payment_fee_schedule:')) return '收款手续费表'
  if (target.startsWith('payment_account:')) return '企业收款账户'
  if (/^\d{4}-\d{2}$/.test(target)) return `${target} 推广发放`
  return '设置'
}

const fixed = (label: string, href: string | null = null): ObjectRef => ({ type: 'fixed', label, href })

type Row = { action: string; user_id: string; target_id: string | null; reason: string; json: Record<string, unknown> | null }

const BY_TARGET: Record<string, (target: string, row: Row) => ObjectRef> = {
  user: (t) => (isUuid(t) ? { type: 'user', id: t } : fixed('联盟会员')),
  org: (t) => (isUuid(t) ? { type: 'org', id: t } : fixed(settingLabel(t))),
  promo: (t, row) => (isUuid(row.json?.org_id) ? { type: 'org', id: row.json.org_id } : fixed(`发放单 #${t}`, '/admin/affiliates?tab=promo')),
  template: (t) => ({ type: 'template', id: t }),
  series: (t) => ({ type: 'series', id: t }),
  seriesSlug: (t) => ({ type: 'seriesSlug', id: t }),
  job: (t) => fixed(`作品 ${jobRef(t)}`, `/admin/jobs?ref=${jobRef(t)}`),
  code: (t, row) => (isUuid(t) ? fixed(row.action === 'save_code' ? `码 ${row.reason}` : '码', `/admin/codes/${t}`) : fixed(settingLabel(t), '/admin/codes/invites')),
  experiment: (t) => fixed(`A/B 实验 #${t}`, '/admin/experiments'),
  blog: (t) => fixed('博客文章', `/admin/blog/${t}`),
  product: (t) => fixed(`商品 ${t}`, `/admin/products?sku=${encodeURIComponent(t)}`),
  provider: () => fixed('出图线路', '/admin/providers'),
  package: () => fixed('企业套餐', '/admin/orgs'),
  affiliateRow: (t) => fixed(`联盟记录 #${t}`, '/admin/affiliates'),
  payment: (t) => fixed(`付款 #${t}`, '/admin/orders'),
  setting: (t) => fixed(settingLabel(t)),
}

/** The object a row is about. Rows whose user_id is the user acted on are about that user. */
export function objectRef(row: Row): ObjectRef | null {
  const def = actionDef(row.action)
  if (def.userIs === 'subject') return { type: 'user', id: row.user_id }
  if (!row.target_id) return null
  return BY_TARGET[def.target]?.(row.target_id, row) ?? null
}
