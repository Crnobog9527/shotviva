// Admin-only copy (DESIGN §7) for the bulk edit confirm step's 原价 → 新价 list.
export const bulkDiffCopy = {
  diffTitle: (count: number) => `积分变化（${count} 个模板）`,
  diffLow: (count: number) => `${count} 个模板的新价低于下限，整批不会保存：`,
  diffSame: (count: number) => `另有 ${count} 个模板的积分不变，没有列出。`,
  noPrice: '不售',
} as const
