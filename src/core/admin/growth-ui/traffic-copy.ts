// Band ③ of the 工作台 (DESIGN §7: Chinese only).
export const TRAFFIC_COPY = {
  title: '流量和转化',
  desc: '这段时间新注册的人走到了哪一步，以及他们从哪里来。',
  detail: '查看明细 →',
  ranges: { today: '今天', '7d': '近 7 天', '30d': '近 30 天' },
  funnelTitle: '转化漏斗',
  steps: { visitors: '访客', signup: '注册', image: '第一次出图', paid: '付费' },
  ofPrevious: '占上一步',
  lost: (count: string) => `少了 ${count} 人`,
  noVisitors: (why: string) => `没有访客数：${why}。下面三步来自数据库，不受影响。`,
  empty: '这段时间还没有新用户注册，也没有访客数据。',
  error: '流量和转化读取失败，其他部分不受影响。刷新重试。',
  sourcesLoading: '来源表读取中…',
} as const
