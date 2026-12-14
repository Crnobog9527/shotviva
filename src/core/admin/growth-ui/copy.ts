// /admin/analytics 「总览」 copy (ARCHITECTURE §16.2b). Admin is Chinese only (DESIGN §7).
// Every number has a one-line plain explanation behind its 「?」.

import type { Range } from '../analytics/range'
import type { NewUserStep } from '../growth/funnel'

type Metric = { label: string; help: string }

export const GROWTH_COPY = {
  views: { overview: '总览', traffic: '流量', funnel: '漏斗', templates: '模板', details: '明细（旧版）' },
  viewLabel: '页面',
  detailsNote:
    '这里是旧版明细，留给需要细看时用。访客没有去掉管理员；「付款环节」「新用户激活」「模板表现」「体验问题」四块还混有测试站的数据。数字以「总览」为准。',
  period: { today: '今天', '7d': '近 7 天', '30d': '近 30 天' } satisfies Record<Range, string>,
  previous: { today: '昨天同一时刻', '7d': '上一个 7 天', '30d': '上一个 30 天' } satisfies Record<Range, string>,
  scope: (admins: number) =>
    `只算真实用户：已去掉管理员账号（${admins} 个）、测试站和爬虫。管理员没登录时的访问认不出来，可能还算在访客里。`,
  freshness: '所有数字每 5 分钟更新一次，数据库和 PostHog 截到同一时刻。',
  trafficLink: '看完整的流量（来源、页面、AI、事件）→',
  // PostHog off (2026-11-21), A7s read instead.
  freshnessA7s:
    'PostHog 已关闭：访客来自 A7s（只算真人，AI 和机器人不算；没登录的管理员访问可能还算在内，按 A7s 站点的时区算天，约 1 分钟更新）；注册、出图和付款来自数据库，每 5 分钟更新一次。',
  headline: {
    chain: (p: { period: string; visitors: string | null; signups: string; images: string; paid: string }) =>
      `${p.period}：${p.visitors === null ? '' : `${p.visitors} 位访客 → `}${p.signups} 人注册 → ${p.images} 人出了第一张图 → ${p.paid} 人付款`,
    money: (payers: string, net: string) => `本期一共 ${payers} 人付款（含老用户），到手 ${net}。`,
    compare: (previous: string) => `和${previous}比`,
  },
  insight: {
    drop: (from: string, to: string, lost: string) => `新用户卡得最多的一步：「${from}」到「${to}」，少了 ${lost} 人。`,
    noSignups: '这段时间还没有新用户注册。',
    noDrop: '这段时间注册的新用户每一步都没有流失。',
  },
  trend: {
    visitors: '访客',
    signups: '注册',
    payers: '付款人数',
    net: '到手收入',
    up: '多了',
    down: '少了',
    same: '持平',
    previous: (value: string) => `上期 ${value}`,
  },
  funnel: {
    title: '用户转化漏斗',
    desc: '这段时间新注册的人，到这段时间结束为止各走到了哪一步。步骤不要求按顺序，一个人只算一次。',
    visitors: { label: '访客', help: '这段时间打开过 shotviva.com 页面的真人，同一个人只算一次。不含管理员和爬虫。' },
    visitorRate: (rate: string) => `访客里 ${rate} 注册了`,
    visitorsA7s: { label: '访客', help: 'A7s 认定的真人访客，同一个人只算一次；AI 和其他机器人不算。没登录的管理员访问可能还算在内。' },
    visitorRateHidden: '访客数比注册数还少（统计少记了），比例先不显示',
    visitorRateHelp: '注册人数 ÷ 访客数。注册的人不一定是这段时间第一次来，所以这是一个比例，不是同一批人。',
    steps: {
      signup: { label: '注册', help: '这段时间新注册的账号数（以数据库为准）。' },
      upload: { label: '上传照片', help: '新用户里，成功上传过至少一张照片的人数。' },
      image: { label: '出第一张图', help: '新用户里，至少成功拿到一张生成图的人数（以数据库为准，免费积分出的也算）。' },
      paywall: { label: '看到付费墙', help: '新用户里，打开过选套餐 / 积分包页面的人数。' },
      checkout: { label: '发起支付', help: '新用户里，点了去付款、被送到 Stripe 或 Waffo 付款页的人数（以数据库的结账记录为准，付没付成都算）。没付成的人在「订单与收入 → 发起支付未完成」。' },
      paid: { label: '付款成功', help: '新用户里，至少付成功一笔的人数（以数据库为准）。' },
    } satisfies Record<NewUserStep, Metric>,
    ofSignups: '占注册',
    lost: (n: string) => `少了 ${n} 人`,
    missing: '这一步的数来自 PostHog，现在没有读到',
    loading: '正在从 PostHog 读取…',
    notConnected: 'PostHog 还没连上',
    a7sLoading: '正在从 A7s 读取…',
    a7sMissing: 'A7s 暂时读不到',
    a7sNotConnected: 'A7s 未连接',
    a7sSteps: '「上传照片」「看到付费墙」没法按注册人群从 A7s 算出来，这两步改看「漏斗」页的 A7s 事件人数：',
    a7sStepsLink: '去「漏斗」页',
    returningTitle: '老用户',
    returningDesc: '这段时间之前注册的人。',
    returning: {
      active: { label: '回来出图', help: '之前注册、这段时间又成功出过图的人数。' },
      paid: { label: '付款', help: '之前注册、这段时间付过款的人数（含续费）。' },
    } satisfies Record<string, Metric>,
    bots: (n: string) => `另有 ${n} 次爬虫或机器访问，没有算进访客。`,
  },
  sources: {
    title: '流量从哪里来',
    desc: '访客按这段时间第一次打开页面时的来路算；注册和付款的人按他们第一次来本站的来路算（往前最多看 90 天）。推广员带来的以后台绑定为准。一个人只算进一个来源。',
    source: '来源',
    columns: {
      visitors: { label: '访客', help: '这段时间从这个来源进站的真人，不含管理员和爬虫。' },
      signups: { label: '注册', help: '这段时间注册的人里，第一次是从这个来源来的人数。' },
      payers: { label: '付款人数', help: '这段时间付过款的人里，第一次是从这个来源来的人数（含老用户）。' },
      net: { label: '到手收入', help: '这些付款人这段时间付的钱，算法和「收入」一样。' },
    } satisfies Record<string, Metric>,
    groups: {
      search: { label: '搜索引擎', help: '搜索结果点进来的。点开看每一家；没单列的（Ecosia、Brave 等）算「其他搜索引擎」。Google 的 AI 概览、AI 模式和普通搜索结果来路一样，都算在 Google 里。' },
      ai: { label: 'AI 助手', help: 'AI 回答里的链接点进来的。点开看每一家。Bing 搜索页里的 Copilot 回答来路是 bing.com，算在 Bing 里；X 里的 Grok 算在 X 里。' },
      social: { label: '社交网站', help: '社交网站、社区上分享的链接点进来的。点开看每一家。微信、小红书、抖音等 App 里打开时常常不带来路，会算成直接访问，除非链接上带了 utm_source 或 ?ref=。' },
      affiliate: { label: '推广员链接', help: '带推广员 ?ref= 短码的链接进来的访客；注册和付款只认后台绑定的推广员。' },
      ads: { label: '广告', help: '点广告进来的：按广告平台的点击标记分（Google 的 gclid / gbraid / wbraid、Microsoft 的 msclkid、TikTok 的 ttclid），或者链接里标了付费推广（utm_medium = cpc 等）。' },
      direct: { label: '直接访问', help: '直接输网址、用书签，或者来路被浏览器或 App 隐藏了。从登录页、付款页跳回来的也算这里。' },
      other: { label: '其他网站', help: '没单列的网站上的链接点进来的，或链接上带了认不出来的 utm_source / ?ref=。' },
      unknown: { label: '认不出来', help: 'PostHog 没记到这个人的浏览（比如拦截了统计、或只在别的设备上逛过），不知道从哪来。' },
    } satisfies Record<string, Metric>,
    sourceLabels: {
      'search:google': 'Google', 'search:bing': 'Bing', 'search:baidu': '百度', 'search:duckduckgo': 'DuckDuckGo',
      'search:yahoo': 'Yahoo', 'search:yandex': 'Yandex', 'search:naver': 'Naver', 'search:sogou': '搜狗', 'search:other': '其他搜索引擎',
      'ai:chatgpt': 'ChatGPT', 'ai:gemini': 'Gemini', 'ai:perplexity': 'Perplexity', 'ai:claude': 'Claude', 'ai:copilot': 'Copilot',
      'ai:deepseek': 'DeepSeek', 'ai:kimi': 'Kimi', 'ai:doubao': '豆包', 'ai:grok': 'Grok', 'ai:other': '其他 AI',
      'social:x': 'X（Twitter）', 'social:reddit': 'Reddit', 'social:youtube': 'YouTube', 'social:xiaohongshu': '小红书',
      'social:facebook': 'Facebook', 'social:instagram': 'Instagram', 'social:tiktok': 'TikTok', 'social:linkedin': 'LinkedIn',
      'social:wechat': '微信', 'social:zhihu': '知乎', 'social:bilibili': 'B 站', 'social:producthunt': 'Product Hunt', 'social:other': '其他社交网站',
      'ads:google': 'Google 广告', 'ads:microsoft': 'Microsoft（Bing）广告', 'ads:tiktok': 'TikTok 广告', 'ads:meta': 'Meta（Facebook / Instagram）广告', 'ads:other': '其他广告',
    } as Record<string, string>,
    showAll: (hidden: string) => `显示全部（另有 ${hidden} 个来源这段时间为 0）`,
    limits:
      '分不出来的几种：Google 的 AI 概览和 AI 模式算在 Google 里；Bing 搜索页里的 Copilot 回答算在 Bing 里；X 里的 Grok 算在 X 里；微信、小红书等 App 里打开常常不带来路，算成直接访问。',
    loading: '正在从 PostHog 读取来源…',
    truncated: '这段时间注册和付款的人太多，PostHog 一次只返回了一部分人的来路，有些人可能被算进了「认不出来」。',
    noPostHog: 'PostHog 没有读到，除了推广员，其他人都先算在「认不出来」里。',
  },
  revenue: {
    title: '收入',
    desc: '以数据库里的付款记录为准，已扣掉税和退款。只加美元订单，不含管理员账号，所以可能比「订单与收入」页少。',
    metrics: {
      net: { label: '到手收入', help: '实收金额去掉税和退款（退款时税按比例一起退，全额退款的订单算 0）。拒付输掉的钱不会从这里扣，本页也不显示拒付结果，要看结果去「拒付」页。' },
      orders: { label: '订单', help: '这段时间付款成功的笔数，含续费。' },
      average: { label: '平均每单', help: '到手收入 ÷ 美元订单数。' },
      payers: { label: '付款人数', help: '这段时间付过款的人数，一个人付几笔只算一次。' },
    } satisfies Record<string, Metric>,
    kindTitle: '新单还是老单',
    kinds: {
      first: { label: '首购', help: '这个用户的第一笔付款。' },
      repeat: { label: '复购', help: '付过款的人又买了一次（不含自动续费）。' },
      renewal: { label: '自动续费', help: '订阅到期自动扣款。' },
    } satisfies Record<string, Metric>,
    typeTitle: '买的是什么',
    types: { plan: '套餐（订阅）', pack: '积分包' },
    channelTitle: '从哪里付的',
    channels: { stripe: 'Stripe', waffo: 'Waffo' },
    count: '笔数',
    amount: '到手',
    refunds: (n: string, amount: string) => `这段时间的订单里，后来退款的有 ${n} 笔，共 ${amount}（已从到手收入里扣掉）`,
    disputes: (n: string, amount: string) => `这段时间新开拒付 ${n} 笔，共 ${amount}`,
    noIssues: '这段时间没有退款和拒付。',
    nonUsd: (n: string) => `另有 ${n} 笔非美元订单，计入笔数，没有加进金额，请到订单页看。`,
    ordersLink: '去订单页看每一笔',
  },
  unavailable: '暂时读不到',
  unavailableBody: '这一块的数据没有读出来，其他块不受影响。稍后刷新再看。',
  unconfigured: 'PostHog 没有开启或还没连上，访客、上传、付费墙和结账在这里暂时没有数（访客数据看 A7s）。',
} as const
