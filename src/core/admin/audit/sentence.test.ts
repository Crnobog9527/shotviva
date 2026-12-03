import { describe, expect, it } from 'vitest'

import { actionDef, actionsOfKind, AUDIT_ACTIONS, AUDIT_KINDS } from './catalog'
import { parseReason } from './reason'
import { auditStory } from './sentence'

const ACTOR = '11111111-2222-4333-8444-555555555555'

describe('audit catalog', () => {
  it('puts every action in exactly one kind and falls back to 其他', () => {
    const grouped = AUDIT_KINDS.flatMap((kind) => actionsOfKind(kind))
    expect(grouped.sort()).toEqual(Object.keys(AUDIT_ACTIONS).sort())
    expect(actionDef('made_up_later')).toMatchObject({ kind: 'other', verb: '其他后台操作' })
  })
})

describe('audit reason', () => {
  it('takes the actor out of 操作人 suffixes and JSON', () => {
    expect(parseReason(`扣回 10 积分 · 操作人 ${ACTOR}`)).toMatchObject({ text: '扣回 10 积分', actorId: ACTOR })
    expect(parseReason(JSON.stringify({ actor: ACTOR, order: 'ORD_1' }))).toMatchObject({ actorId: ACTOR, text: null })
  })

  it('reads before → after from whole rows, nested fields and from/to', () => {
    const rows = parseReason(JSON.stringify({ before: { name: 'A', credits: 10, updated_at: 'x' }, after: { name: 'A', credits: 20, updated_at: 'y' } }))
    expect(rows.changes).toEqual([{ field: 'credits', before: '10', after: '20' }])
    expect(parseReason(JSON.stringify({ signup_bonus_credits: { before: null, after: 5 } })).changes).toEqual([{ field: 'signup_bonus_credits', before: null, after: '5' }])
    expect(parseReason(JSON.stringify({ from: 'a', to: 'b', affiliate: true })).changes).toEqual([{ field: null, before: 'a', after: 'b' }])
  })

  it('keeps the admin typed reason from JSON', () => {
    expect(parseReason(JSON.stringify({ org_id: 'x', reason: '补偿' })).note).toBe('补偿')
  })

  it('leaves plain text alone', () => {
    expect(parseReason('not json {')).toMatchObject({ json: null, text: 'not json {', actorId: null })
  })
})

describe('audit sentence per kind', () => {
  it('credits', () => {
    expect(auditStory('clawback_payment', `扣回 10 积分 · 操作人 ${ACTOR}`, '7')).toMatchObject({ sentence: '扣回 10 积分', actorId: ACTOR })
    expect(auditStory('decide_refund', '退款工单：approved 1234', null).sentence).toBe('同意退款 $12.34')
    expect(auditStory('decide_refund', '退款工单：rejected', null).sentence).toBe('拒绝退款')
  })

  it('ban keeps the typed reason', () => {
    expect(auditStory('ban_user', '刷单', null)).toMatchObject({ sentence: '封禁用户', note: '刷单', actorId: null })
  })

  it('org', () => {
    expect(auditStory('org_grant', 'bank_grant:5000:req-1', 'org').sentence).toBe('给企业加 5,000 积分（线下到账）')
    expect(auditStory('partner_promo_topup', JSON.stringify({ credits: 300, reason: '补发' }), '1')).toMatchObject({ sentence: '给企业推广池追加 300 积分', note: '补发' })
  })

  it('affiliate', () => {
    expect(auditStory('affiliate_rebind', '∅ → abc 客户要求', 'u')).toMatchObject({ changes: [{ field: '归属', before: '无', after: 'abc' }], note: '客户要求' })
    expect(auditStory('affiliate_commission_release', 'void: 退款了', '9')).toMatchObject({ sentence: '作废佣金', note: '退款了' })
    expect(auditStory('affiliate_set', 'suspended', 'u').sentence).toBe('暂停联盟会员')
    expect(auditStory('affiliate_decide', '资料不全', 'u')).toMatchObject({ sentence: '审核联盟申请', note: '资料不全' })
  })

  it('template', () => {
    expect(auditStory('series_set_active', '系列管理批量下架：季节换新', 's')).toMatchObject({ sentence: '下架系列', note: '季节换新' })
    expect(auditStory('series_set_active', '系列管理批量上架：无备注', 's').note).toBeNull()
    expect(auditStory('template_sync_active', 'T93 sync from preview run 3: unpublished', 't').sentence).toBe('下架模板（测试站同步）')
  })

  it('settings and other', () => {
    expect(auditStory('gallery_setting', 'false', 'gallery_auto_approve').sentence).toBe('关闭创作库自动通过')
    expect(auditStory('set_code_active', '停用', 'c').sentence).toBe('停用码')
    expect(auditStory('moderate_work', 'rejected:ip', 'j')).toMatchObject({ sentence: '驳回创作库作品', note: '原因：侵权' })
    expect(auditStory('blog_publish', 'en/how-to', 'b').sentence).toBe('发布博客文章')
  })
})

describe('audit sentence: amounts and new values', () => {
  it('says a negative org grant takes credits', () => {
    expect(auditStory('org_grant', 'admin_adjust:-90:r', 'o').sentence).toBe('从企业扣 90 积分（后台调整）')
  })

  it('lists the new values when only those are kept', () => {
    expect(auditStory('org_update', JSON.stringify({ name: '新名字', expected_updated_at: 'x' }), 'o').changes).toEqual([{ field: 'name', before: null, after: '新名字' }])
    expect(auditStory('org_update', JSON.stringify({ signup_bonus_credits: { before: 1, after: 2 } }), 'o').changes).toEqual([{ field: 'signup_bonus_credits', before: '1', after: '2' }])
  })
})
