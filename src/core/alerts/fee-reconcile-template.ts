import type { ArkReconcileAlert, FeeReconcileIssue, PaymentFeeReconcileAlert } from './alert-kinds'

// F4 (ARCHITECTURE §6.2 订单手续费 · 对账): the Owner's copy for one reconciliation run's findings.

const FEE_NAMES: Record<string, string> = {
  acquiring: '收单费', intl_card: '国际卡附加', fx: '换汇', mp: 'Managed Payments 3.5%', billing: '订阅费 0.7%',
  radar: '风控 Radar', refund_fee: '退款手续费',
}
const CHANNEL_NAMES: Record<string, string> = { stripe: 'Stripe', waffo: 'Waffo' }
const dollars = (cents: number | null) => `$${((cents ?? 0) / 100).toFixed(2)}`

type Named = FeeReconcileIssue & { channelName: string; feeName: string }

const LINES: Record<FeeReconcileIssue['issue'], (item: Named) => string> = {
  unreconciled: (i) => `${i.channelName} 付款 #${i.ref} 已 ${i.days ?? '?'} 天还没对上真实${i.feeName}`,
  mismatch: (i) => `${i.channelName} 付款 #${i.ref} ${i.feeName}预估 ${dollars(i.estimateCents)}、实际 ${dollars(i.actualCents)}`,
  batch_mismatch: (i) => `${i.channelName} 批量扣费 ${dollars(i.actualCents)}（${i.feeName}）对不上当天的付款` +
    (i.estimateCents === null ? '' : `（按费率算 ${dollars(i.estimateCents)}）`),
  batch_unknown: (i) => `${i.channelName} 有一笔不认识的扣费 ${dollars(i.actualCents)}`,
}

const COUNTS: [FeeReconcileIssue['issue'], string][] = [
  ['unreconciled', '笔超时还没拿到真实手续费'],
  ['mismatch', '笔真实手续费和预估差得多'],
  ['batch_mismatch', '条 Stripe 批量扣费对不上付款'],
  ['batch_unknown', '条 Stripe 扣费类型不认识'],
]

function feeIssue(item: FeeReconcileIssue): string {
  const named = { ...item, channelName: CHANNEL_NAMES[item.channel] ?? item.channel, feeName: item.fee ? (FEE_NAMES[item.fee] ?? item.fee) : '手续费' }
  return LINES[item.issue](named)
}

// One message per run that found something: counts, the first five, then how many in all.
export function paymentFeeReconcile(alert: PaymentFeeReconcileAlert): { line: string; path: string } {
  const parts = COUNTS.map(([issue, words]) => [alert.issues.filter(i => i.issue === issue).length, words] as const)
    .filter(([count]) => count > 0).map(([count, words]) => `${count} ${words}`)
  const shown = alert.issues.slice(0, 5).map(feeIssue).join('；')
  const more = alert.issues.length > 5 ? ` 等 ${alert.issues.length} 项` : ''
  return {
    line: `【手续费对账】${parts.join('，')}。例如：${shown}${more}。付款不受影响；佣金先按预估费用，确认期满后再等最多 14 天。请到后台联盟页核对。`,
    path: '/admin/affiliates',
  }
}

// Seedream recovery E: the Owner's copy for a day where Ark billed more images than we recorded.
export function arkReconcile(a: ArkReconcileAlert): { line: string; path: string } {
  if ('error' in a) {
    return { line: `【火山出图对账】${a.day} 的火山用量没取到（${a.error}），今天没有对账。请检查对账用的只读密钥和 API Key 资源 ID 是否还有效。`, path: '/admin/jobs' }
  }
  if ('mismatch' in a) {
    return {
      line: `【火山出图对账】${a.day} 火山按条件查到约 ${a.mismatch.ark} 张图，我们的记录有 ${a.mismatch.ours} 张，火山远少于我们，说明对账条件没对上（API Key 资源 ID、模型名或计费方式），这几天的对账不可信。`
        + '请到火山方舟 → 用量统计核对同一天的用量，并检查 ARK_RECONCILE_APIKEY_ID 和出图线路里的模型名。',
      path: '/admin/jobs',
    }
  }
  const hours = a.hours.slice(0, 6).map((hour) => `${String(hour.hour).padStart(2, '0')} 点 火山约 ${hour.ark} / 我们 ${hour.ours}`).join('；')
  return {
    line: `【火山出图对账】${a.day} 火山按正式站 Key 计费约 ${a.ark} 张图，我们的记录只有 ${a.ours} 张，多计费约 ${a.extra} 张`
      + (hours ? `（${hours}${a.hours.length > 6 ? ' 等' : ''}）` : '') + '。'
      + '可能是图生成了但没回到我们手里，也可能是同一个 Key 上还有别的调用；量少的日子差 1–2 张也可能只是零点前后跨天的任务。请到出图记录按时段查「可能已计费」的任务。',
    path: '/admin/jobs',
  }
}
