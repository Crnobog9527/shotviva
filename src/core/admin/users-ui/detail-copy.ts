import type { UserTab } from './dialog-url'

// The user detail dialog's tabs and 概览 (DESIGN §7.1 详情). Chinese only, like copy.ts.
export const DETAIL_COPY = {
  tabsLabel: '用户详情分区',
  tabs: {
    overview: '概览',
    jobs: '出图记录',
    ledger: '积分流水',
    payments: '付款与订阅',
    channels: '渠道与企业',
    other: '其他',
  } satisfies Record<UserTab, string>,
  overview: {
    membership: '会员',
    until: (day: string) => `到期 ${day}`,
    flags: '待处理',
    note: '后台备注',
    noNote: '没有备注。',
    noteUnavailable: '备注没读到，刷新再看。',
    recentJobs: (n: number) => `最近 ${n} 次出图`,
    allJobs: '全部出图记录 →',
    recentLedger: (n: number) => `最近 ${n} 条积分流水`,
    allLedger: '全部积分流水 →',
    ledgerPaged: '积分流水正在看后面的页，最近几条在「积分流水」回到第一页查看。',
  },
  flags: {
    shortfall: (n: number) => `${n} 笔付款有欠扣积分`,
    disputed: (n: number) => `${n} 笔付款在争议中`,
    blockedInvite: '有一个没生效的邀请码',
    refusals: (n: number) => `24 小时内换脸被拒 ${n} 次`,
  },
  channels: {
    referrer: '推荐人',
    noReferrer: '没有推荐人。',
    org: '所在企业',
    noOrg: '不在任何企业里。',
    orgUnavailable: '企业身份没读到，刷新再看。',
    orgSeat: (role: 'owner' | 'member', name: string) => `${role === 'owner' ? '企业主管理员' : '企业员工'} · ${name}`,
    openOrg: '打开企业 →',
    affiliate: '联盟身份',
  },
  other: { refusals: '换脸被拒' },
  checkouts: {
    title: (n: number) => (n > 0 ? `发起支付（最近 ${n} 次，含已付款）` : '发起支付'),
    intro: '每次点付款、被送到 Stripe 或 Waffo 付款页都记一行，和「发起支付未完成」同一份记录、同样的状态；管理员账号的也显示。',
    columns: { createdAt: '下单时间', product: '商品和价格', channel: '渠道', method: '付款方式', status: '状态' },
    empty: '还没有发起过付款。',
    failed: '发起支付记录没读到，刷新再看。',
    summaryTitle: '付款',
    summary: (payments: number, unfinished: number, last: string | null) =>
      `付款成功 ${payments} 笔 · 发起未完成 ${unfinished} 次 · ${last ? `最近发起 ${last}` : '从没发起过付款'}`,
    open: '看付款与订阅 →',
  },
} as const
