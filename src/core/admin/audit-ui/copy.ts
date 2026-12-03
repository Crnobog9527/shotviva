// 操作记录 page words (DESIGN §7.1 §6). Interface Chinese only.
export const AUDIT_COPY = {
  title: '操作记录',
  intro: '后台每一次留了记录的操作：谁、什么时候、做了什么、改前 → 改后、原因。',
  filters: {
    object: '对象',
    objectPlaceholder: '邮箱、手机号、企业名或 SV 编号、模板名',
    kind: '动作类型',
    actor: '操作人',
    from: '开始日期',
    to: '结束日期',
  },
  columns: { time: '时间', actor: '操作人', what: '做了什么', object: '对象' },
  notRecorded: '未记录',
  notRecordedHint: '这类操作写记录时没有记下是哪位管理员',
  reason: '原因',
  emptyTitle: '还没有操作记录',
  emptyBody: '后台做了会留记录的操作（封禁、调积分、企业加积分、模板上下架等）后，这里会出现。',
  objectMissingTitle: '没找到这个对象',
  objectMissingBody: '没有邮箱、手机号、企业名或模板名对得上。换个写法试试，或者清除筛选。',
  changeArrow: '→',
  changedTo: '改为',
  none: '无',
} as const

// Field names as the change lines show them; a field not listed keeps its own name.
export const FIELD_LABELS: Readonly<Record<string, string>> = {
  name: '名称',
  status: '状态',
  active: '启用',
  credits: '积分',
  admin_note: '备注',
  promo_partner: '推广发放',
  signup_bonus_credits: '注册赠送积分',
  signup_bonus_backfill: '补发注册赠送',
  affiliate_enabled: '联盟',
  affiliate_levels: '联盟级数',
  early_features: '抢先功能',
  concurrency: '同时出图上限',
  per_window: '时段出图上限',
  batch_max: '批量上限',
  multi_template_max: '多模板上限',
  batch_zip: '批量打包下载',
  enabled: '开关',
}

// Raw values the change lines show often; anything else is shown as written.
export const VALUE_LABELS: Readonly<Record<string, string>> = {
  true: '是',
  false: '否',
  active: '启用',
  suspended: '已停用',
  removed: '已移除',
  banned: '已封禁',
  pending: '待审核',
  rejected: '已拒绝',
}
