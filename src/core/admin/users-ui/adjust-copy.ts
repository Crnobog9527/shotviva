// 调整积分 copy shared by the single-user and the batch dialogs (DESIGN §7: Chinese only).

// The largest change per adjustment, as the server's input schema allows.
export const MAX_ADJUST = 100_000

const verb = (amount: number) => `${amount > 0 ? '加' : '扣'} ${Math.abs(amount)}`

export const ADJUST_COPY = {
  pools: { free: '免费', paid: '付费' },
  poolPlaceholder: '请选择积分池',
  pickPool: '先选要调的积分池（付费或免费）。',
  amountHint: `数量填不为 0 的整数：正数加，负数减，一次最多 ${MAX_ADJUST}。`,
  reasonMissing: '再填写原因。',
  one: (pool: string, amount: number, before: number, after: number) => `${pool}积分${verb(amount)}：余额 ${before} → ${after}。`,
  many: (n: number, pool: string, amount: number, before: string, after: string) => `给 ${n} 人的${pool}积分各${verb(amount)}：余额 ${before} → ${after}。`,
  belowOne: (pool: string, before: number, amount: number) => `${pool}积分余额 ${before}，扣 ${-amount} 后会小于 0，不能提交。`,
  belowMany: (pool: string, below: number, amount: number) => `其中 ${below} 人${pool}积分扣 ${-amount} 后会小于 0，整批不会执行。`,
  paidRefundHint: '退款要收回积分的，请到那笔订单上点「扣回剩余积分」，不要在这里扣。',
} as const
