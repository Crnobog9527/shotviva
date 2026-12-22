import type { DisputeEvidenceFacts, WaffoComplaintAlert, WaffoDisputeFacts } from './alert-kinds'

// T82: the evidence is drafted; say what is left for the Owner and by when.
const STAGED_TODO: Record<DisputeEvidenceFacts['responder'], string> = {
  shotviva: '申诉证据已整理成草稿，请到后台检查后提交',
  stripe: '这笔由 Stripe 应诉（Managed Payments），证据草稿已存给 Stripe 参考，不用你提交',
}

const DRAFT_TODO: Record<Exclude<DisputeEvidenceFacts['draft'], 'staged'>, string> = {
  failed: '证据草稿这次没能存到 Stripe（Stripe 重发通知时会自动重试），请到后台看看，必要时直接在 Stripe 后台提交',
  skipped: 'Stripe 上这笔已经不接受证据，请到后台看看',
}

export function evidenceLine(e: DisputeEvidenceFacts, due: string): string {
  const ban = e.autoBanned ? '账号已自动封禁。' : ''
  const todo = e.draft === 'staged' ? STAGED_TODO[e.responder] : DRAFT_TODO[e.draft]
  return `${ban}${todo}，${due}。`
}

// The Owner's message for a Waffo chargeback. Waffo takes the answer in its own Dashboard only, and
// refunding a charged-back payment pays the buyer twice, so every message says both.

const STAGE: Record<WaffoDisputeFacts['stage'], string> = {
  filed: '',
  second_cycle: '这笔拒付进入了第二轮。',
  reversed: '这笔拒付之前判我们赢，现在又有变化，之前还回的积分没有再扣，请到后台看看。',
  unmatched: '通知里没有付款编号，没能自动对上付款，积分和账号都没有动，需要手动处理。',
}

export function waffoDisputeLine(facts: WaffoDisputeFacts, subject: string, credits: string | null, due: string | null): string {
  const ban = facts.autoBanned ? '账号已自动封禁。' : ''
  const todo = `请到 Waffo 后台的 Risk 页面选择申诉或接受${due ? `，${due}` : ''}。`
  return `【拒付】${subject}${credits ? `，${credits}` : ''}。${ban}${STAGE[facts.stage]}${todo}不要再给这笔退款，否则会赔两次；如果是自动续费订阅，请在 Waffo 后台一并取消。`
}

// A buyer's complaint (not a chargeback). Escalated: the payment channel took it over, nothing to answer.
const COMPLAINT: Record<WaffoComplaintAlert['stage'], string> = {
  created: '发起了投诉',
  reopened: '重新打开了投诉',
  message: '的投诉有新消息',
  escalated: '的投诉已被支付渠道接管',
}

export function waffoComplaintLine(alert: WaffoComplaintAlert, who: string, payment: string, due: string | null): string {
  const head = `【买家投诉】${who} 对 ${payment} 这笔付款${COMPLAINT[alert.stage]}（${alert.wechat ? '微信支付' : 'Waffo 买家中心'}）。`
  if (alert.stage === 'escalated') return `${head}Waffo 上已关闭，由渠道处理，可到 Waffo 后台的 Risk 页面查看。`
  return `${head}请到 Waffo 后台的 Risk 页面回复${due ? `，${due}` : ''}。逾期不回复，Waffo 可能直接退款给买家。这不是银行拒付，积分和账号都没有动。`
}
