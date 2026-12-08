// 「发起支付未完成」 copy (DESIGN §7: the admin is Chinese only, kept out of site/messages).
export const UNFINISHED_COPY = {
  title: '发起支付未完成',
  intro:
    '点了付款、被送到 Stripe 或 Waffo 付款页，但没有付成的人。时间都是北京时间。付款页过期前显示「付款页未过期」，过期没付显示「已过期未付」（按付款页有效期算：Waffo 30 分钟，Stripe 一般 24 小时）。「之后已付」表示这个人后来另外付过款（换了方式或渠道），不算流失。只记 v2 价目的结账，不记卡号等付款信息；管理员账号不算在内。',
  // Waffo's dashboard dates an unpaid order by when it closed it, hours later (Owner 2026-12-08).
  waffoIntro:
    '和 Waffo 后台对账：这里的「下单时间」对应 Waffo 订单详情里的「下单时间」。Waffo 关闭未付订单要晚几个小时，它的交易列表按关闭那条记日期，所以可能跨到第二天，看每行的「Waffo 关闭」。在 Waffo 后台搜索框里粘贴外部订单号、订单 ID 或交易 ID（点一下就复制）。',
  filters: { unfinished: '只看未完成', all: '全部（含已付款）' },
  columns: {
    createdAt: '下单时间',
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
  waffo: {
    externalId: '外部订单号',
    orderId: '订单 ID',
    paymentId: '交易 ID',
    ordered: 'Waffo 下单',
    closed: 'Waffo 关闭',
    timedOut: '超时关闭',
    payments: { pending: '处理中', succeeded: '成功', failed: '失败', canceled: '已关闭' } as Record<string, string>,
    none: 'Waffo 还没有订单（一般是没在付款页点提交）',
    unavailable: '暂时查不到 Waffo 订单，稍后刷新',
    copy: (what: string) => `复制${what}`,
    copied: '已复制',
  },
  empty: '还没有未完成的付款。',
  emptyAll: '还没有人发起过付款。',
  next: '下一页',
  first: '回到第一页',
  failed: '暂时读不到结账记录，稍后刷新再看。',
} as const
