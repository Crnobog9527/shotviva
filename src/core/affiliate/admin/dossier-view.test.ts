import { createElement } from 'react'
import { createClient } from '@supabase/supabase-js'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { unknownIdentity } from '@/core/admin/user-identity/types'
import { formatAdminPhone } from '@/core/admin/users/label'
import { DirectoryTable, DossierMetrics } from './dossier-directory'
import { ProfileFacts } from './dossier-profile'
import type { DossierDetail } from './dossier-read'
import { MembersView } from './members-view'
import { href, parseFilters } from './query'

const APPROVER = '00000000-0000-4000-8000-0000000000a1'
const PARENT = '00000000-0000-4000-8000-0000000000b2'
// The shared identity read, faked: everyone has the profile's contacts and a note.
const who = (id: string) => ({
  ...unknownIdentity(id), email: id === APPROVER ? 'boss@example.test' : 'qa@example.test', phone: '+8613900000000',
  identity: { label: id === PARENT ? '上级备注' : null, affiliate: null, org: null },
})

const profile: DossierDetail = {
  id: '00000000-0000-4000-8000-000000000001', user_id: '00000000-0000-4000-8000-000000000001',
  slug: 'qa-name', name: '陈某', email: 'qa@example.test', phone: '+8613900000000',
  status: 'active', source: null, team_enabled: true, team_count: 2,
  earned: 1600, confirmed: 800, unwithdrawn: -149, paid: 1496, registered_at: '2025-10-01T23:12:00Z',
  created_at: '2026-05-03T12:00:00Z', approved_at: null, approved_by: null, parent_user_id: null,
  country: 'CN', payout_method: 'wise', payout_details: 'QA', us_person: false, terms_version: 'v2',
  terms_accepted_at: null, reject_reason: null, reapply_allowed: false, rates: [], admin_note: null, admin_label: null,
  application: { channel_type: 'xiaohongshu', audience: '1k_10k' }, is_org: false, org_l2_defaults: null,
}

it('renders searchable identities and all four amounts, including a negative unwithdrawn balance', () => {
  const html = renderToStaticMarkup(createElement(DirectoryTable, { items: [profile], filters: { tab: 'affiliates' }, who }))
  for (const value of ['陈某', 'qa-name', 'qa@example.test', formatAdminPhone('+8613900000000')!, '16.00', '8.00', '1.49', '14.96']) {
    expect(html).toContain(value)
  }
  expect(html).toMatch(/>-[^<]*1\.49</)
  expect(html).toContain('id=' + profile.user_id)
})
it('tags enterprise accounts with 企业 in the directory and the profile, and personal ones not', () => {
  const personal = renderToStaticMarkup(createElement(DirectoryTable, { items: [profile], filters: { tab: 'affiliates' }, who }))
  expect(personal).not.toContain('>企业<')
  const org = { ...profile, is_org: true }
  expect(renderToStaticMarkup(createElement(DirectoryTable, { items: [org], filters: { tab: 'affiliates' }, who }))).toContain('>企业<')
  expect(renderToStaticMarkup(createElement(ProfileFacts, { member: org, who }))).toContain('· 企业')
})
it('shows the account registration time separately from joining the program; #419 and older answers both display', () => {
  const html = renderToStaticMarkup(createElement(ProfileFacts, { member: profile, who }))
  for (const value of ['2025-10-02 07:12', '2026-05-03 20:00', '小红书', '1,000 到 1 万', '中国']) expect(html).toContain(value)
  const legacy = { ...profile, application: { audience: 'Local workshop' } }
  expect(renderToStaticMarkup(createElement(ProfileFacts, { member: legacy, who }))).toContain('Local workshop')
})
it('validates commission IDs in dossier history links at the signed bigint boundary', () => {
  const query = { tab: 'affiliates', section: 'bonuses', id: profile.id }
  expect(parseFilters({ ...query, commission: '9223372036854775807' }).success).toBe(true)
  expect(parseFilters({ ...query, commission: '9223372036854775808' }).success).toBe(false)
})

it('explains team and frozen commissions in the same terms as the directory', () => {
  const html = renderToStaticMarkup(createElement(DossierMetrics, { row: profile }))
  expect(html).toContain('累计佣金包含所有未作废的本人佣金和团队奖励，包括风控冻结佣金')
  expect(html).toContain('未提现佣金为可结算余额加待确认佣金，不含冻结佣金')
})
it.each(['affiliates', 'applications'] as const)('keeps the private search on the %s list only', async (tab) => {
  const filters = { tab, q: 'unrelated-person@example.test', review: 'rejected' as const }
  const list = renderToStaticMarkup(createElement(DirectoryTable, { items: [profile], filters, who }))
  expect(list).toContain('联盟会员')
  expect(list).toContain('id=' + profile.id)
  expect(list).not.toContain('unrelated-person')
  const old = { ...filters, id: profile.id, section: 'commissions' as const, commission: '21', historyCursor: 'next' }
  const db = createClient('http://localhost', 'test')
  const clean = href({ ...old, q: undefined })
  await expect(MembersView({ db, filters: old, actor: profile.id, action: async () => '' }))
    .rejects.toMatchObject({ digest: 'NEXT_REDIRECT;replace;' + clean + ';307;' })
  expect(href(old)).toBe(clean)
  expect(clean).toContain('commission=21&historyCursor=next')
  expect(clean).not.toContain('q=')
  expect(href({ ...filters, cursor: 'list-page' })).toContain('q=unrelated-person%40example.test')
})
it('shows the admin label instead of the unnamed placeholder, and falls back to it when none is set', () => {
  const render = (item: DossierDetail) => renderToStaticMarkup(createElement(DirectoryTable, { items: [item], filters: { tab: 'affiliates' }, who }))
  const blank = { ...profile, name: null }
  expect(render(blank)).toContain('未填写姓名')
  const labelled = render({ ...blank, admin_label: '小红书-阿杰' })
  expect(labelled).toContain('小红书-阿杰')
  expect(labelled).not.toContain('未填写姓名')
})

it('names the account, the approver and the direct upline with the shared identity, each opening the user dialog', () => {
  const html = renderToStaticMarkup(createElement(ProfileFacts, { member: { ...profile, approved_by: APPROVER, parent_user_id: PARENT }, who }))
  for (const id of [profile.user_id, APPROVER, PARENT]) expect(html).toContain(`href="/admin/users?user=${id}"`)
  expect(html).toContain('boss@example.test')
  expect(html).toContain('上级备注')
  expect(html).toContain(`href="/admin/affiliates?tab=affiliates&amp;id=${PARENT}"`)
  expect(html).not.toMatch(new RegExp(`>${APPROVER}<`))
})
