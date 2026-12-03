// 结算单分成两张表后的文案（Owner 2026-12-03）：企业的在「企业客户 › 企业结算单」，个人的留在联盟营销。
export const SCOPE_COPY = {
  orgName: '企业',
  orgNameFilter: '企业名称',
  orgIntro: '企业联盟账号的结算单。打款、暂缓、作废的规则和个人结算单相同；企业结算单标记已付时要填当天汇率和人民币实付。',
  personalNote: '这里只列个人联盟会员的结算单。企业的在「企业客户 › 企业结算单」。',
  orgDue: (n: number) => `另有 ${n} 张企业结算单待付款 →`,
  oneAccount: '当前只看一家企业的账号。',
  allOrgs: '看全部企业结算单',
  memberPayouts: '结算单（在企业客户里）',
} as const
