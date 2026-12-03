// 单个企业「积分」页签文案：两个积分池、到账确认框、月度发放单、流水操作人。后台只有中文。
const NUMBER = new Intl.NumberFormat('en-US')
const n = (value: number) => NUMBER.format(value)

export const CREDITS_COPY = {
  // 积分池
  heldPaid: (held: number) => `成员手里另有 ${n(held)}`,
  // 到账确认框
  bankTitle: (org: string, credits: number) => `给 ${org} 的付费积分池加 ${n(credits)} 积分`,
  adjustTitle: (org: string, delta: number) => `更正 ${org} 的付费积分池：${delta > 0 ? '加' : '减'} ${n(Math.abs(delta))} 积分`,
  bankConfirm: (credits: number) => `加 ${n(credits)} 积分`,
  adjustConfirm: (delta: number) => `${delta > 0 ? '加' : '减'} ${n(Math.abs(delta))} 积分`,
  poolLabel: '付费积分池',
  notePackage: (name: string) => `套餐：${name}`,
  noteCny: (yuan: string) => `实收人民币 ¥${yuan}（仅参考，不参与换算）`,
  noteReference: (ref: string) => `转账参考号 / 合同号：${ref}`,
  undo: '发错了用「后台更正」冲回，流水里会留下两笔记录。',
  bankReasons: ['对公转账到账', '合同首付款', '续费到账'],
  adjustReasons: ['录错数量冲回', '补偿出图问题', '客户要求'],
  amountInvalid: '先在表单里填好积分（到账为正整数或选套餐；更正为非零整数）。',
  poolNegative: (after: number) => `付费积分池会变成 ${n(after)}，不能低于 0。`,
  review: '核对并发放',
  grantHintConfirm: '线下到账后给企业付费积分池加积分。点「核对并发放」会先弹出确认框，显示改前改后的余额。实收人民币只是参考，不参与换算。同一张表单的重复点击只会发放一次。',
  // 月度发放单
  sheetsTitle: '月度推广发放单',
  sheetsHint: '只读。确认、驳回、临时追加都在「企业客户 › 月度发放单」里做。',
  sheetsOpen: '去月度发放单处理',
  sheetsEmpty: '这家企业还没有月度发放单（不是渠道商，或还没到发放日）。',
  sheetsLimit: (shown: number) => `只显示最近 ${shown} 个月`,
  colMonth: '月份',
  colTotal: '合计积分',
  colStatus: '状态',
  colDecided: '处理时间',
  // 流水
  colActor: '操作人',
  actorSystem: '系统',
} as const
