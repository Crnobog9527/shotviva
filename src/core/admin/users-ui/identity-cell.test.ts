import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { unknownIdentity, type AdminUserIdentity } from '../user-identity/types'
import type { UserDetailData } from '../users/detail-types'
import { detailIdentity } from './detail-identity'
import { UserIdentityCell } from './identity-cell'
import { IdentityTags, LabelSaver } from './user-identity'

const ID = '029febaf-8bfe-4c5c-8ef5-282dcf82c84a'
const ORG = '55555555-5555-4555-8555-555555555555'
const P = '44444444-4444-4444-8444-444444444444'

const full: AdminUserIdentity = {
  id: ID,
  email: 'buyer@example.test',
  phone: '8618481573641',
  contactEmail: null,
  role: 'user',
  bannedAt: null,
  identity: { label: '周姐介绍的餐厅', affiliate: { status: 'active', note: '小红书 KOC' }, org: { id: ORG, role: 'member', name: '凉山州天财商龙' } },
  referrer: { partnerId: P, name: '周姐', slug: 'zhou', status: 'active', enterprise: false, source: 'signup', at: null, memberId: null, viaId: null },
}

const save = async () => ({ ok: true as const, value: null })

const render = (user: AdminUserIdentity, props: { status?: boolean; editable?: boolean } = {}) => {
  const cell = createElement(UserIdentityCell, { user, status: props.status })
  return renderToStaticMarkup(props.editable ? createElement(LabelSaver.Provider, { value: save }, cell) : cell)
}

describe('UserIdentityCell', () => {
  it('shows the person as the user list does: contact, phone, referrer, note, org seat, affiliate note', () => {
    const html = render(full)
    expect(html).toContain('buyer@example.test')
    expect(html).toContain('+86 184 8157 3641')
    expect(html).toContain(`href="/admin/users?user=${ID}"`)
    expect(html).toContain('推荐人')
    expect(html).toContain('周姐')
    expect(html).toContain(`href="/admin/affiliates?tab=affiliates&amp;id=${P}"`)
    expect(html).toContain('周姐介绍的餐厅')
    expect(html).toContain('企业员工 · 凉山州天财商龙')
    expect(html).toContain(`href="/admin/orgs/${ORG}"`)
    expect(html).toContain('联盟备注：小红书 KOC')
  })

  it('shows the payment-page email as unverified, and keeps the account named by its own contact', () => {
    const html = render({ ...full, email: null, contactEmail: 'paid@example.test' })
    expect(html).toContain('paid@example.test')
    expect(html).toContain('来自付款页，未验证')
    expect(html).toContain('+86 184 8157 3641</a>')
  })

  it('does not repeat the account email as a contact email', () => {
    const html = render({ ...full, contactEmail: 'Buyer@Example.test' })
    expect(html).not.toContain('联系邮箱')
    expect(render(full)).not.toContain('联系邮箱')
  })

  it('names a phone sign-up by its phone, once', () => {
    const html = render({ ...full, email: null })
    expect(html.match(/>\+86 184 8157 3641</g)).toHaveLength(1)
  })

  it('offers the note editor only where the layout gives the save action', () => {
    expect(render(full)).not.toContain('改备注')
    expect(render(full, { editable: true })).toContain('改备注')
    expect(render({ ...full, identity: { label: null, affiliate: null, org: null } }, { editable: true })).toContain('加备注')
  })

  it('shows nothing extra for an account with no referrer, seat or note', () => {
    const html = render({ ...full, phone: null, identity: { label: null, affiliate: null, org: null }, referrer: null })
    expect(html).toContain('buyer@example.test')
    for (const text of ['推荐人', '企业', '联盟', '备注']) expect(html).not.toContain(text)
  })

  it('still names and links a person whose identity read failed', () => {
    const html = render(unknownIdentity(ID))
    expect(html).toContain(ID)
    expect(html).toContain(`href="/admin/users?user=${ID}"`)
  })

  it('marks banned and admin accounts unless the screen has its own status column', () => {
    expect(render({ ...full, bannedAt: '2026-12-02T00:00:00Z' })).toContain('已封禁')
    expect(render({ ...full, bannedAt: '2026-12-02T00:00:00Z' }, { status: false })).not.toContain('已封禁')
    expect(render({ ...full, role: 'admin' })).toContain('管理员')
  })
})

describe('the user dialog', () => {
  it('shows the same referrer and enterprise tags in its header', () => {
    const data = {
      user: { id: ID, email: full.email, phone: full.phone, role: 'user', bannedAt: null, referrer: full.referrer },
      extras: { identity: full.identity, contactEmail: null },
    } as unknown as UserDetailData
    const user = detailIdentity(data)
    expect(user).toEqual(full)
    const html = renderToStaticMarkup(createElement(IdentityTags, { user }))
    expect(html).toContain('周姐')
    expect(html).toContain('企业员工 · 凉山州天财商龙')
    expect(html).not.toContain('周姐介绍的餐厅')
  })
})
