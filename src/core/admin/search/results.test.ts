import { describe, expect, it } from 'vitest'

import { firstHit, flatHits, groupHits, searchable, type SearchHit } from './results'

const hit = (kind: SearchHit['kind'], key: string): SearchHit => ({ kind, key, label: key, hint: null, href: `/x/${key}`, userId: null })

describe('admin search results', () => {
  it('searches only 2 to 120 characters, trimmed', () => {
    expect(searchable(' a ')).toBeNull()
    expect(searchable('  ab ')).toBe('ab')
    expect(searchable('x'.repeat(121))).toBeNull()
  })

  it('groups in a fixed order, drops duplicates and keeps at most 5 a kind', () => {
    const hits = [hit('template', 't1'), hit('user', 'u1'), hit('user', 'u1'), ...['o1', 'o2', 'o3', 'o4', 'o5', 'o6'].map((k) => hit('org', k))]
    const groups = groupHits(hits)
    expect(groups.map((group) => [group.label, group.hits.map((h) => h.key)])).toEqual([
      ['用户', ['u1']],
      ['企业', ['o1', 'o2', 'o3', 'o4', 'o5']],
      ['模板', ['t1']],
    ])
    expect(firstHit(groups)?.key).toBe('u1')
    expect(flatHits(groups).map((h) => h.key)).toEqual(['u1', 'o1', 'o2', 'o3', 'o4', 'o5', 't1'])
    expect(firstHit([])).toBeNull()
  })
})
