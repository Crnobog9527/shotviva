import { describe, expect, it } from 'vitest'

import { navGroups } from './nav-groups'
import { adminNavItems } from './nav-items'
import { parseOpen, toggled } from './use-open-groups'

describe('admin nav groups (Owner 2026-12-03)', () => {
  it('keeps the daily four open and folds the rest, in sidebar order', () => {
    const groups = navGroups(adminNavItems({ wishlist: true, gallery: true }), '/admin')
    expect(groups.map((group) => [group.key, group.folds])).toEqual([
      ['workbench', false],
      ['users', false],
      ['orgs', false],
      ['templates', false],
      ['finance', true],
      ['promo', true],
      ['content', true],
      ['system', true],
    ])
    expect(groups.flatMap((group) => group.items)).toHaveLength(26)
  })

  it('puts every entry in exactly one group', () => {
    const items = adminNavItems({ wishlist: true, gallery: true })
    const grouped = navGroups(items, '/admin').flatMap((group) => group.items.map((item) => item.key))
    expect([...grouped].sort()).toEqual(items.map((item) => item.key).sort())
  })

  it("adds a group's to-dos up for its heading", () => {
    const items = adminNavItems({ wishlist: false, gallery: true, affiliate: true }, { tickets: 2, inquiries: 3, gallery: 4, affiliates: 1 })
    const count = (key: string) => navGroups(items, '/admin').find((group) => group.key === key)?.count
    expect(count('users')).toBe(2)
    expect(count('orgs')).toBe(3)
    expect(count('content')).toBe(4)
    expect(count('promo')).toBe(1)
    expect(count('finance')).toBe(0)
  })

  it('marks the group of the page on screen, including pages an entry covers', () => {
    const items = adminNavItems({ wishlist: false })
    const current = (path: string) => navGroups(items, path).filter((group) => group.current).map((group) => group.key)
    expect(current('/admin/orders')).toEqual(['finance'])
    expect(current('/admin/templates/profiles')).toEqual(['templates'])
    expect(current('/admin/references')).toEqual([])
  })

  it('leaves out a group with nothing to show', () => {
    const none = navGroups(adminNavItems({ wishlist: false }).filter((item) => item.group !== 'content'), '/admin')
    expect(none.map((group) => group.key)).not.toContain('content')
  })

  it('remembers open groups as a sorted list and forgets closed ones', () => {
    expect(toggled('', 'system', true)).toBe('system')
    expect(toggled('system', 'finance', true)).toBe('finance,system')
    expect(toggled('finance,system', 'system', false)).toBe('finance')
    expect(toggled('finance', 'finance', true)).toBe('finance')
    expect([...parseOpen('')]).toEqual([])
  })
})
