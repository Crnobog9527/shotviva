import { describe, expect, it } from 'vitest'

import { adminNavItems, currentItem, isCurrent } from './nav-items'

const ORDER = [
  'overview',
  'analytics',
  'users',
  'jobs',
  'tickets',
  'suspicious',
  'orgs',
  'inquiries',
  'templates',
  'home',
  'generation',
  'orders',
  'disputes',
  'products',
  'costs',
  'affiliates',
  'codes',
  'requests',
  'announcements',
  'footerBadges',
  'blog',
  'features',
  'audit',
  'trace',
  'experiments',
]

describe('admin nav', () => {
  it('lists the pages by daily work and drops the review entry while the wishlist is off (Owner 2026-12-03)', () => {
    expect(adminNavItems({ wishlist: true }).map((item) => item.key)).toEqual(ORDER)
    expect(adminNavItems({ wishlist: false }).map((item) => item.key)).not.toContain('requests')
  })

  it('lists 操作记录 under 系统, after 功能开关 (Owner 2026-12-03)', () => {
    const items = adminNavItems({ wishlist: false })
    expect(items.find((item) => item.key === 'audit')).toMatchObject({ href: '/admin/audit', label: '操作记录', group: 'system' })
    expect(currentItem('/admin/audit', items)?.key).toBe('audit')
  })

  it('gives 可疑注册 its own entry under 用户 (Owner 2026-12-03)', () => {
    const items = adminNavItems({ wishlist: false })
    expect(currentItem('/admin/users/suspicious', items)?.key).toBe('suspicious')
    expect(currentItem('/admin/users', items)?.key).toBe('users')
  })

  it('always links to 联盟营销, whose page holds the program switch (Owner 2026-11-27)', () => {
    expect(adminNavItems({ wishlist: false, affiliate: true }).map(item => item.href)).toContain('/admin/affiliates')
    expect(adminNavItems({ wishlist: false, affiliate: false }).map(item => item.href)).toContain('/admin/affiliates')
  })

  it('shows the open-ticket count on 工单 only, and none at 0 (T27)', () => {
    const items = adminNavItems({ wishlist: false }, { tickets: 4 })
    expect(items.find((item) => item.key === 'tickets')?.count).toBe(4)
    expect(items.filter((item) => item.count !== undefined)).toHaveLength(1)
    expect(adminNavItems({ wishlist: false }, { tickets: 0 }).find((item) => item.key === 'tickets')?.count).toBeUndefined()
  })

  it('shows the new-inquiry count on 企业咨询, beside 工单 (T86)', () => {
    const items = adminNavItems({ wishlist: false }, { tickets: 2, inquiries: 3 })
    expect(items.find((item) => item.key === 'inquiries')).toMatchObject({ href: '/admin/inquiries', label: '企业咨询', count: 3 })
    expect(items.find((item) => item.key === 'tickets')?.count).toBe(2)
    expect(adminNavItems({ wishlist: false }, { inquiries: 0 }).find((item) => item.key === 'inquiries')?.count).toBeUndefined()
  })

  it('highlights the overview only on /admin and other entries on their sub-pages', () => {
    expect(isCurrent('/admin', '/admin')).toBe(true)
    expect(isCurrent('/admin/', '/admin')).toBe(true)
    expect(isCurrent('/admin/users', '/admin')).toBe(false)
    expect(isCurrent('/admin/users/abc', '/admin/users')).toBe(true)
    expect(isCurrent('/admin/usersx', '/admin/users')).toBe(false)
    expect(currentItem('/admin/jobs', adminNavItems({ wishlist: false }))?.key).toBe('jobs')
  })

  it('shows 创作库审核 with its pending count only on a site with a gallery (T108)', () => {
    expect(adminNavItems({ wishlist: false }).some((item) => item.key === 'gallery')).toBe(false)
    const items = adminNavItems({ wishlist: false, gallery: true }, { gallery: 4 })
    expect(items.find((item) => item.key === 'gallery')).toMatchObject({ href: '/admin/gallery', label: '创作库审核', count: 4 })
  })
})

describe('admin nav counts', () => {
  it('shows the pending promotion grant sheets on 企业客户, where they are confirmed (Owner 2026-12-03)', () => {
    const items = adminNavItems({ wishlist: false, affiliate: true }, { orgs: 2 })
    expect(items.find((item) => item.key === 'orgs')?.count).toBe(2)
    expect(items.find((item) => item.key === 'affiliates')?.count).toBeUndefined()
    expect(adminNavItems({ wishlist: false, affiliate: true }, { orgs: 0 }).find((item) => item.key === 'orgs')?.count).toBeUndefined()
  })

  it('marks the template module pages under the right entry (Owner 2026-11-27)', () => {
    const items = adminNavItems({ wishlist: false })
    const at = (path: string) => currentItem(path, items)?.key
    expect(at('/admin/templates')).toBe('templates')
    expect(at('/admin/templates/series')).toBe('templates')
    expect(at('/admin/templates/profiles')).toBe('generation')
    expect(at('/admin/templates/dishware')).toBe('generation')
    expect(at('/admin/templates/edit')).toBe('generation')
    expect(at('/admin/providers')).toBe('generation')
    expect(at('/admin/references')).toBeUndefined()
    expect(at('/admin/home')).toBe('home')
    expect(at('/admin/home/zh')).toBe('home')
    expect(at('/admin/templates/categories')).toBe('templates')
  })
})
