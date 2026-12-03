// The shared admin list's own words (DESIGN §7.1 §2, §8). Lists pass their own empty-state lines.
export const DATA_LIST_COPY = {
  search: '搜索',
  filter: '筛选',
  clear: '清除筛选',
  any: '全部',
  pager: '翻页',
  previous: '上一页',
  next: '下一页',
  pageOf: (page: number, pages: number) => `第 ${page} / ${pages} 页`,
  total: (total: number) => `共 ${total.toLocaleString('zh-CN')} 条`,
  pageSize: '每页条数',
  perPage: (size: number) => `每页 ${size} 条`,
  noMatchTitle: '没有符合筛选的结果',
  noMatchBody: '换个条件，或者清除筛选看全部。',
  sortedDesc: '（从新到旧）',
  sortedAsc: '（从旧到新）',
} as const
