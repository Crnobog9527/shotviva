// 「发起支付未完成」 copy (DESIGN §7: the admin is Chinese only, kept out of site/messages).
export const UNFINISHED_COPY = {
  title: '发起支付未完成',
  intro:
    '点了付款、被送到 Stripe 或 Waffo 付款页，但没有付成的人。付款页过期前显示「付款页未过期」，过期没付显示「已过期未付」（Waffo 付款页 30 分钟过期，Stripe 一般 24 小时）。「之后已付」表示这个人后来另外付过款（换了方式或渠道），不算流失。只记 v2 价目的结账，不记卡号等付款信息；管理员账号不算在内。',
  filters: { unfinished: '只看未完成', all: '全部（含已付款）' },
  columns: {
    createdAt: '发起时间',
    user: '用户',
    product: '商品和价格',
    channel: '渠道',
    method: '付款方式',
    status: '状态',
    sinceSignup: '注册到发起',
    pvuv: 'PVUV 访客',
  },
  status: { paid: '已付款', open: '付款页未过期', expired: '已过期未付' },
  laterPaid: '之后已付',
  methods: { card: '银行卡', cn_card: '中国银行卡', alipay: '支付宝', wechat_pay: '微信支付' } as Record<string, string>,
  channels: { stripe: 'Stripe', waffo: 'Waffo' },
  forms: { subscription: '自动续费', one_time: '单笔' } as Record<string, string>,
  inWechat: '微信内打开',
  locale: (locale: string) => (locale === 'zh' ? '中文站' : '英文站'),
  images: (n: number) => `出图 ${n} 张`,
  sinceSignup: (minutes: number) => {
    if (minutes < 60) return `${minutes} 分钟`
    if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`
    return `${Math.floor(minutes / 1440)} 天`
  },
  // PVUV identifies a signed-in visitor by this user id (pvuv('identify'), server events' user_id);
  // its dashboard has no per-visitor address, so the id is shown to paste into its visitor search.
  pvuvHint: '在 PVUV 访客里搜这个 ID',
  pvuvHref: 'https://pvuv.ai/sites',
  pvuvOpen: '打开 PVUV',
  session: '付款页编号',
  empty: '还没有未完成的付款。',
  emptyAll: '还没有人发起过付款。',
  next: '下一页',
  first: '回到第一页',
  failed: '暂时读不到结账记录，稍后刷新再看。',
} as const
