// Every action admin_audit_log allows (its check constraint, supabase/schema.sql), what kind of
// change it is, whose id `user_id` holds and what `target_id` points at. Read from the writing SQL
// functions; the PR that added this page lists them in a table.
//
// userIs: 'actor' — user_id is the admin who did it (most actions). 'subject' — user_id is the
// user acted on; the actor is then only in the reason text (操作人 <uuid>, or "actor" in JSON) or
// not recorded at all (ban, unban, view_work, replay_checkout, decide_refund).

export const AUDIT_KINDS = ['credits', 'ban', 'org', 'affiliate', 'template', 'settings', 'other'] as const
export type AuditKind = (typeof AUDIT_KINDS)[number]

export type TargetKind =
  | 'none' | 'user' | 'org' | 'job' | 'ticket' | 'payment' | 'dispute' | 'checkout' | 'template' | 'series'
  | 'seriesSlug' | 'code' | 'experiment' | 'blog' | 'product' | 'provider' | 'affiliateRow' | 'promo' | 'package' | 'setting'

export type ActionDef = { kind: AuditKind; verb: string; userIs: 'actor' | 'subject'; target: TargetKind }

const a = (kind: AuditKind, verb: string, target: TargetKind, userIs: 'actor' | 'subject' = 'actor'): ActionDef => ({ kind, verb, userIs, target })

export const AUDIT_ACTIONS: Readonly<Record<string, ActionDef>> = {
  ban_user: a('ban', '封禁用户', 'none', 'subject'),
  unban_user: a('ban', '解封用户', 'none', 'subject'),
  view_work: a('other', '客服查看作品', 'job', 'subject'),
  moderate_work: a('other', '审核创作库作品', 'job'),
  replay_checkout: a('credits', '重放 Stripe 付款', 'checkout', 'subject'),
  decide_refund: a('credits', '处理退款工单', 'ticket', 'subject'),
  submit_dispute: a('credits', '提交拒付申诉证据', 'dispute', 'subject'),
  clawback_payment: a('credits', '扣回积分', 'payment', 'subject'),
  payment_acknowledge: a('credits', '标记付款已知晓', 'payment', 'subject'),
  payment_unacknowledge: a('credits', '撤销付款已知晓', 'payment', 'subject'),
  waffo_renewal_settled: a('credits', '确认 Waffo 续费已到账', 'ticket', 'subject'),
  waffo_renewal_refunded: a('credits', '确认 Waffo 续费已退款', 'ticket', 'subject'),
  payment_fees_start: a('settings', '开始记录收款手续费', 'setting'),
  save_code: a('settings', '保存码', 'code'),
  set_code_active: a('settings', '启用或停用码', 'code'),
  catalog_save: a('settings', '保存商品', 'product'),
  catalog_prepare: a('settings', '准备发布商品', 'product'),
  catalog_publish: a('settings', '发布商品', 'product'),
  catalog_retry: a('settings', '重试发布商品', 'product'),
  catalog_archive: a('settings', '归档商品价格', 'product'),
  catalog_waffo: a('settings', '同步商品到 Waffo', 'product'),
  gallery_setting: a('settings', '修改创作库设置', 'setting'),
  provider_declare_tiers: a('settings', '给出图线路声明额外分辨率', 'provider'),
  partner_resolution: a('settings', '修改企业出图默认分辨率', 'setting'),
  experiment_save: a('settings', '保存 A/B 实验', 'experiment'),
  experiment_start: a('settings', '开始 A/B 实验', 'experiment'),
  experiment_pause: a('settings', '暂停 A/B 实验', 'experiment'),
  experiment_resume: a('settings', '恢复 A/B 实验', 'experiment'),
  experiment_end: a('settings', '结束 A/B 实验', 'experiment'),
  experiment_archive_variant: a('settings', '归档实验版本', 'experiment'),
  experiment_delete: a('settings', '删除 A/B 实验', 'experiment'),
  experiment_restore_default: a('settings', '实验位置恢复默认', 'experiment'),
  affiliate_create: a('affiliate', '开通联盟会员', 'user'),
  affiliate_decide: a('affiliate', '审核联盟申请', 'user'),
  affiliate_set: a('affiliate', '修改联盟会员', 'user'),
  affiliate_rebind: a('affiliate', '改客户归属', 'user'),
  affiliate_adjust: a('affiliate', '调整联盟余额', 'affiliateRow'),
  affiliate_commission_release: a('affiliate', '放行或作废佣金', 'affiliateRow'),
  affiliate_payout_decide: a('affiliate', '处理结算单', 'affiliateRow'),
  affiliate_settings: a('affiliate', '修改联盟设置', 'setting'),
  affiliate_recompute: a('affiliate', '重算一笔付款的佣金', 'payment'),
  org_create: a('org', '新建企业', 'org'),
  org_update: a('org', '修改企业设置', 'org'),
  org_grant: a('org', '给企业加积分', 'org'),
  org_package_save: a('org', '保存企业套餐', 'package'),
  org_add_member: a('org', '添加企业成员', 'org'),
  org_transfer_owner: a('org', '转让企业负责人', 'org'),
  partner_promo_set: a('org', '修改企业推广设置', 'org'),
  partner_promo_confirm: a('org', '确认月度推广发放单', 'promo'),
  partner_promo_reject: a('org', '驳回月度推广发放单', 'promo'),
  partner_promo_run: a('org', '生成月度推广发放单', 'setting'),
  partner_promo_topup: a('org', '给企业推广池追加积分', 'promo'),
  partner_promo_void: a('org', '作废月度推广发放单', 'promo'),
  template_delete: a('template', '删除模板', 'template'),
  template_apply_active: a('template', '上架或下架模板（导入脚本）', 'template'),
  template_apply_cover: a('template', '更换模板封面（导入脚本）', 'template'),
  template_sync_active: a('template', '同步模板上下架（测试站同步）', 'template'),
  template_sync_sale: a('template', '同步模板开售（测试站同步）', 'template'),
  series_set_active: a('template', '上架或下架系列', 'series'),
  series_set_show_members: a('template', '修改系列成员单独展示', 'series'),
  series_delete: a('template', '删除系列', 'series'),
  series_sync_active: a('template', '同步系列上下架（测试站同步）', 'seriesSlug'),
  series_sync_delete: a('template', '同步删除系列（测试站同步）', 'seriesSlug'),
  blog_save: a('other', '保存博客文章', 'blog'),
  blog_publish: a('other', '发布博客文章', 'blog'),
  blog_unpublish: a('other', '撤下博客文章', 'blog'),
}

export const KIND_LABELS: Readonly<Record<AuditKind, string>> = {
  credits: '积分与付款',
  ban: '封禁',
  org: '企业',
  affiliate: '联盟',
  template: '模板',
  settings: '设置',
  other: '其他',
}

const UNKNOWN: ActionDef = { kind: 'other', verb: '其他后台操作', userIs: 'actor', target: 'none' }

/** An action added by a later migration but not here yet still shows, as 其他. */
export function actionDef(action: string): ActionDef {
  return AUDIT_ACTIONS[action] ?? UNKNOWN
}

export function actionsOfKind(kind: AuditKind): string[] {
  return Object.entries(AUDIT_ACTIONS).filter(([, def]) => def.kind === kind).map(([name]) => name)
}

/** Actions whose user_id is the admin who did it. */
export function actorActions(): string[] {
  return Object.entries(AUDIT_ACTIONS).filter(([, def]) => def.userIs === 'actor').map(([name]) => name)
}

/** Actions whose user_id is the user acted on. */
export function subjectActions(): string[] {
  return Object.entries(AUDIT_ACTIONS).filter(([, def]) => def.userIs === 'subject').map(([name]) => name)
}
