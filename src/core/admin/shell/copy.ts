// Admin shell copy. The admin UI is Chinese only and is not localised (DESIGN §7, AGENTS §9).
export const SHELL_COPY = {
  brand: '管理后台',
  navLabel: '后台导航',
  backToSite: '回到网站',
  signedInAs: '当前账号',
  menu: '切换页面',
  // The admin's own loading and error pages (DESIGN §7.1.8).
  loading: '正在读取…',
  error: {
    title: '这一页没读出来',
    body: '数据没有被改动。可以直接重试；如果一直不行，把下面的编号发给开发。',
    retry: '重试',
    home: '回到工作台',
    digest: '错误编号',
  },
  nav: {
    overview: '工作台',
    analytics: '流量与转化',
    experiments: 'A/B 实验',
    users: '用户',
    suspicious: '可疑注册',
    tickets: '工单',
    inquiries: '企业咨询',
    orders: '订单与收入',
    products: '商品目录',
    codes: '邀请码与活动码',
    affiliates: '个人联盟营销',
    orgs: '企业客户',
    disputes: '拒付',
    jobs: '出图记录',
    trace: '水印追查',
    costs: '成本对账',
    templates: '模板与系列',
    home: '首页展示',
    generation: '出图设置',
    requests: '需求审核',
    gallery: '创作库审核',
    announcements: '公告横幅',
    blog: '博客',
    features: '功能开关',
    audit: '操作记录',
  },
  // The sidebar's groups (Owner 2026-12-03): the daily four stay open, the rest fold away.
  groups: {
    workbench: '工作台',
    users: '用户管理',
    orgs: '企业业务',
    templates: '模板',
    finance: '财务',
    promo: '推广',
    content: '内容',
    system: '系统',
  },
  // The admin's own not-found page: a record that does not exist, or an address with a typo.
  notFound: {
    title: '找不到这一页',
    body: '这条记录不存在或已被删除，也可能是地址输错了。数据没有被改动。',
    home: '回到工作台',
  },
  // The tabs inside a module (Owner 2026-11-27).
  tabs: {
    templates: '模板',
    series: '系列',
    categories: '分类',
    homeDefault: '默认',
    homeZh: '中文站',
    homeEn: '英文站',
    bundles: '组合库',
    providers: 'AI 供应商',
    profiles: '模板出图配置',
    dishware: '器皿图库',
    edit: '作品编辑规则',
  },
} as const

export type AdminNavKey = keyof typeof SHELL_COPY.nav
export type AdminNavGroupKey = keyof typeof SHELL_COPY.groups
