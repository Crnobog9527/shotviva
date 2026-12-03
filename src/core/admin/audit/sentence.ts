import { actionDef } from './catalog'
import { NOISE_FIELDS, parseReason, shortValue, type AuditChange, type ParsedReason } from './reason'

// One Chinese sentence per row (DESIGN §7.1 §6): what was done, plus the admin's own words and
// before → after when the row carries them. Most actions read as their verb; the ones below
// carry more in their reason and say it.

export type AuditStory = { sentence: string; note: string | null; changes: AuditChange[]; actorId: string | null }

type Told = { sentence?: string; note?: string | null; changes?: AuditChange[] }
type Describe = (p: ParsedReason, target: string | null) => Told

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('zh-CN') : '—')
const after = (text: string | null, sep: string) => (text && text.includes(sep) ? text.slice(text.indexOf(sep) + sep.length).trim() : '')
const usd = (cents: string) => '$' + (Number(cents) / 100).toFixed(2)
const SWITCHES: Record<string, string> = { gallery_enabled: '创作库', gallery_auto_approve: '创作库自动通过' }
const MODERATION: Record<string, string> = { sexual: '色情', violence: '暴力', hate: '仇恨', minor: '涉及未成年', privacy: '隐私', ip: '侵权', spam: '垃圾内容', quality: '质量', other: '其他' }
const AFFILIATE_STATE: Record<string, string> = { active: '启用联盟会员', suspended: '暂停联盟会员', banned: '封禁联盟会员', annotate: '修改联盟会员备注', settings: '修改联盟会员设置' }
const AFFILIATE_DECISION: Record<string, string> = { active: '通过联盟申请', rejected: '拒绝联盟申请' }

const humanNote: Describe = (p) => ({ note: p.text })
// The reason is already a Chinese sentence: 扣回 N 积分 / 标记已知晓 · 状态 · 已退 N.
const asSentence: Describe = (p) => ({ sentence: p.text ?? undefined })
const flip = (yes: string, no: string, test: (text: string) => boolean): Describe => (p) => ({ sentence: test(p.text ?? '') ? yes : no })

function newValues(p: ParsedReason): Told {
  if (!p.json || p.changes.length > 0) return {}
  const changes = Object.entries(p.json).filter(([field]) => !NOISE_FIELDS.has(field)).slice(0, 4)
  return { changes: changes.map(([field, value]) => ({ field, before: null, after: shortValue(value) })) }
}

function seriesNote(text: string | null): string | null {
  const note = after(text, '：')
  return note && note !== '无备注' ? note : null
}

const DESCRIBE: Record<string, Describe> = {
  ban_user: humanNote,
  unban_user: humanNote,
  affiliate_adjust: humanNote,
  clawback_payment: asSentence,
  payment_acknowledge: asSentence,
  decide_refund: (p) => {
    const [decision, cents] = after(p.text, '：').split(' ')
    if (decision === 'rejected') return { sentence: '拒绝退款' }
    return { sentence: cents ? '同意退款 ' + usd(cents) : '同意退款' }
  },
  set_code_active: flip('停用码', '启用码', (text) => text === '停用'),
  gallery_setting: (p, target) => ({ sentence: (p.text === 'true' ? '开启' : '关闭') + (SWITCHES[target ?? ''] ?? '创作库设置') }),
  moderate_work: (p) => {
    if (p.text === 'approved') return { sentence: '通过创作库作品' }
    const code = after(p.text, ':')
    return { sentence: '驳回创作库作品', note: '原因：' + (MODERATION[code] ?? code) }
  },
  affiliate_decide: (p) => {
    if (p.text?.startsWith('allow_reapply')) return { sentence: '允许重新申请联盟' }
    const decided = AFFILIATE_DECISION[p.text ?? '']
    return decided ? { sentence: decided } : { note: p.text }
  },
  affiliate_set: (p) => ({ sentence: AFFILIATE_STATE[p.text ?? ''] }),
  affiliate_rebind: (p) => {
    const [before, , to, ...rest] = (p.text ?? '').split(' ')
    const label = (value: string | undefined) => (!value || value === '∅' ? '无' : value)
    return { changes: [{ field: '归属', before: label(before), after: label(to) }], note: rest.join(' ').trim() || null }
  },
  affiliate_commission_release: (p) => ({ sentence: (p.text ?? '').startsWith('void') ? '作废佣金' : '放行佣金', note: after(p.text, ':') || null }),
  affiliate_payout_decide: (p) => {
    const [states = '', ...rest] = (p.text ?? '').split(': ')
    const [before, to] = states.split(' -> ')
    return { changes: to ? [{ field: '状态', before: before ?? null, after: to }] : [], note: rest.join('；') || null }
  },
  org_grant: (p) => {
    const [kind, credits] = (p.text ?? '').split(':')
    const amount = Number(credits)
    const how = kind === 'bank_grant' ? '线下到账' : '后台调整'
    return { sentence: amount < 0 ? `从企业扣 ${num(-amount)} 积分（${how}）` : `给企业加 ${num(amount)} 积分（${how}）` }
  },
  // Only the new values are kept: each changed field 「改为」 its value.
  org_update: newValues,
  affiliate_settings: newValues,
  partner_promo_topup: (p) => ({ sentence: `给企业推广池追加 ${num(p.json?.credits)} 积分` }),
  partner_promo_confirm: (p) => ({ sentence: `确认 ${String(p.json?.period ?? '')} 推广发放单，共 ${num(p.json?.total)} 积分` }),
  series_set_active: (p) => ({ sentence: (p.text ?? '').includes('批量下架') ? '下架系列' : '上架系列', note: seriesNote(p.text) }),
  series_set_show_members: (p) => ({ sentence: (p.text ?? '').includes('关闭') ? '关闭系列成员单独展示' : '开启系列成员单独展示', note: seriesNote(p.text) }),
  template_apply_active: (p) => ({ sentence: (p.text ?? '').includes('unpublished') ? '下架模板（导入脚本）' : '上架模板（导入脚本）', note: after(after(p.text, 'unpublished'), ':') || null }),
  template_sync_active: flip('下架模板（测试站同步）', '上架模板（测试站同步）', (text) => text.endsWith('unpublished')),
  series_sync_active: flip('下架系列（测试站同步）', '上架系列（测试站同步）', (text) => text.endsWith('unpublished')),
  template_sync_sale: flip('模板停售（测试站同步）', '模板开售（测试站同步）', (text) => text.endsWith('sale closed')),
}

export function auditStory(action: string, reason: string, target: string | null): AuditStory {
  const parsed = parseReason(reason)
  const told: Told = DESCRIBE[action]?.(parsed, target) ?? {}
  return {
    sentence: told.sentence || actionDef(action).verb,
    note: told.note !== undefined ? told.note : parsed.note,
    changes: told.changes ?? parsed.changes,
    actorId: parsed.actorId,
  }
}
