// 单个企业「设置」页签文案：三处开关一览、停用企业确认框。后台只有中文。
const NUMBER = new Intl.NumberFormat('en-US')
const n = (value: number) => NUMBER.format(value)

export const SETTINGS_COPY = {
  // 一览
  overviewTitle: '这家企业开了什么',
  overviewHint: '工作台、企业联盟营销、渠道商三处的现状。工作台和联盟在下面的「企业设置」里改；渠道商在「月度发放单」页签最下面改；比例、结算、停用联盟账号在联盟会员详情里改。',
  workspace: '工作台（用量与积分池）',
  affiliate: '企业联盟营销',
  partner: '渠道商（每月推广积分）',
  on: '启用',
  off: '已停用',
  notOn: '未开',
  levels: (levels: 1 | 2) => (levels === 2 ? '一级和二级' : '只有一级'),
  editBelow: '在下方修改',
  partnerOpen: '去月度发放单修改',
  partnerNeedsAffiliate: '要先开企业联盟营销才能设为渠道商',
  accountOpen: '去联盟会员详情改比例、结算',
  programOff: '已开，但不生效',
  programOffNote: '「联盟营销」总开关关着，所有企业联盟和个人推广员现在都不生效。只想关这一家企业：在下方「企业设置」取消勾选「开启企业联盟营销」并保存。',
  programOpen: '去联盟营销开总开关',
  // 停用确认框
  suspendTitle: (org: string) => `停用 ${org} 的工作台（企业用量与积分池）`,
  suspendStatus: '工作台',
  suspendNotes: (members: number, pool: number) => [
    `${n(members)} 位成员的企业用量加成不再生效，主管理员不能操作积分池。`,
    `付费积分池里的 ${n(pool)} 积分和成员手里的积分都保持不变。`,
    '员工专用链接暂时加不进新成员。企业联盟营销不受影响。',
  ],
  suspendUndo: '把状态改回「启用」再保存即可恢复。',
  suspendConfirm: '停用工作台并保存',
} as const
