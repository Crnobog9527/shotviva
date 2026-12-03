import { describe, expect, it } from 'vitest'

import { labelNeeds, toEntry, type AuditRow } from './entries'
import { actorClause, combineClauses, objectClause } from './filter-query'
import { parseAuditFilters } from './filters'
import type { Labels } from './labels'

const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001'
const USER = 'bbbbbbbb-0000-4000-8000-000000000002'
const ORG = 'cccccccc-0000-4000-8000-000000000003'
const GONE = 'dddddddd-0000-4000-8000-000000000004'
const row = (patch: Partial<AuditRow>): AuditRow => ({ id: 1, action: 'org_grant', user_id: ADMIN, target_id: ORG, reason: 'bank_grant:100:r', created_at: '2026-12-03T02:00:00Z', ...patch })
const labels: Labels = { users: new Map([[ADMIN, 'owner@example.test'], [USER, 'cook@example.test']]), orgs: new Map([[ORG, '海岸餐饮']]), templates: new Map([['hotpot-1', '火锅一号']]), series: new Map() }
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-/i

describe('audit entries', () => {
  it('names the actor and the org, never an id', () => {
    const entry = toEntry(row({}), labels)
    expect(entry).toMatchObject({ actor: { label: 'owner@example.test' }, object: { type: 'link', label: '海岸餐饮', href: `/admin/orgs/${ORG}` }, kindLabel: '企业' })
  })

  it('makes the user acted on the object, and says when no actor was kept', () => {
    const entry = toEntry(row({ action: 'ban_user', user_id: USER, target_id: null, reason: '刷单' }), labels)
    expect(entry.actor).toBeNull()
    expect(entry.object).toEqual({ type: 'user', id: USER, label: 'cook@example.test' })
  })

  it('finds the actor in the reason and replaces ids in free text', () => {
    const clawback = toEntry(row({ action: 'clawback_payment', user_id: USER, target_id: '42', reason: `扣回 5 积分 · 操作人 ${ADMIN}` }), labels)
    expect(clawback.actor?.label).toBe('owner@example.test')
    const rebind = toEntry(row({ action: 'affiliate_rebind', target_id: USER, reason: `∅ → ${GONE} 改错了` }), labels)
    expect(JSON.stringify(rebind)).not.toMatch(new RegExp(`"(sentence|note|label|after|before)":"[^"]*${GONE}`))
    expect(rebind.changes[0]?.after).toBe('已删除的账号')
    expect(JSON.stringify(rebind.changes)).not.toMatch(UUID)
  })

  it('links templates to their editor', () => {
    expect(toEntry(row({ action: 'template_delete', target_id: 'hotpot-1', reason: '模板列表删除已下架模板' }), labels).object).toEqual({ type: 'link', label: '火锅一号', href: '/admin/templates?edit=hotpot-1' })
  })

  it('gathers each kind of label once per page', () => {
    const needs = labelNeeds([row({}), row({ id: 2 }), row({ id: 3, action: 'template_delete', target_id: 'hotpot-1' }), row({ id: 4, action: 'org_add_member', reason: `member:${USER}` })])
    expect(needs).toEqual({ users: [ADMIN, USER], orgs: [ORG], templates: ['hotpot-1'], series: [], seriesSlugs: [] })
  })
})

describe('audit filters', () => {
  it('reads the address and drops what does not parse', () => {
    const filters = parseAuditFilters({ kind: 'org', actor: 'nope', from: '2026-12-01', page: '2', size: '50', sort: 'time' })
    expect(filters).toMatchObject({ kind: 'org', actor: undefined, from: '2026-12-01', page: 2, size: 50, sort: { column: 'time', descending: false } })
    expect(filters.query).toEqual({ kind: 'org', from: '2026-12-01', page: '2', size: '50', sort: 'time' })
    expect(parseAuditFilters({ kind: 'mystery', size: '7' })).toMatchObject({ kind: undefined, size: 30, page: 1, query: {} })
  })

  it('builds one or-filter for actor and object together', () => {
    const actor = actorClause(ADMIN)
    expect(actor).toContain(`and(user_id.eq.${ADMIN},action.in.(`)
    expect(actor).toContain(`reason.ilike.*${ADMIN}*`)
    const object = objectClause([ORG], [USER])
    expect(object).toContain(`target_id.in.(${ORG})`)
    expect(object).toContain(`and(user_id.in.(${USER}),action.in.(ban_user`)
    expect(objectClause([], [])).toBeNull()
    expect(combineClauses([actor])).toBe(actor.slice(3, -1))
    expect(combineClauses([actor, object!])).toBe(`and(${actor},${object})`)
  })
})
