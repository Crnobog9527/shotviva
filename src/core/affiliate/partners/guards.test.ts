import { beforeEach, expect, it, vi } from 'vitest'
import { AppError } from '@/core/errors'

const deps = vi.hoisted(() => ({ enabled: vi.fn(), user: vi.fn(), account: vi.fn(), terms: vi.fn(), settings: vi.fn(), openSettings: vi.fn(), canApply: vi.fn(), orgMember: vi.fn(), summary: vi.fn(), fees: vi.fn(), promo: vi.fn() }))
vi.mock('./terms', () => ({ publishedTerms: deps.terms }))
vi.mock('../feature', () => ({ isAffiliateEnabled: deps.enabled }))
vi.mock('@/core/auth', () => ({ getSessionUser: deps.user, requireApiUser: deps.user, loginPath: (next: string) => '/login?next=' + encodeURIComponent(next) }))
vi.mock('./repository', () => ({ readAccount: deps.account, readSettings: deps.settings, readOpenEnrollmentSettings: deps.openSettings, canApply: deps.canApply, isOrgMember: deps.orgMember, readOrgName: async () => 'Acme Studio', readSummary: deps.summary, readFees: deps.fees }))
vi.mock('./promo-month', () => ({ readPromoMonth: deps.promo }))
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  connection: async () => {},
}))
vi.mock('@/core/i18n/server', () => ({ localized: async (path: string) => '/zh' + path, currentLocale: async () => 'zh' }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => Object.assign((key: string) => key, { has: () => true }),
}))
vi.mock('next-intl', async (original) => ({ ...(await original<object>()), useTranslations: () => (key: string) => key }))
import { EnrollmentScreen } from './enrollment'
import { EnterpriseScreen, EnterpriseScreenHeader } from './enterprise'
import { PartnerScreen, TermsScreen } from './screen'
import { exportCommissions } from './csv'

beforeEach(() => {
  vi.resetAllMocks()
  deps.openSettings.mockResolvedValue({ terms_version: '1', apply_min_level: 'none' })
  deps.orgMember.mockResolvedValue(false)
  deps.settings.mockResolvedValue({ terms_version: '1' })
  deps.summary.mockResolvedValue({})
  deps.fees.mockResolvedValue({})
  deps.promo.mockResolvedValue(null)
})
it('keeps the intro public while guarding application, portal and export with operations off', async () => {
  deps.enabled.mockResolvedValue(false)
  deps.openSettings.mockResolvedValue(null)
  const props = { search: Promise.resolve({}) }
  const intro = await EnrollmentScreen(props)
  expect(intro.props.children).toBeUndefined()
  for (const load of [() => PartnerScreen(props), () => EnrollmentScreen({ ...props, mode: 'apply' }), () => TermsScreen()]) {
    await expect(load()).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
  }
  await expect(exportCommissions('en')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  expect(deps.user).not.toHaveBeenCalled()
})
it('rejects an anonymous CSV request before reading any affiliate account', async () => {
  deps.enabled.mockResolvedValue(true)
  deps.user.mockRejectedValue(new AppError('UNAUTHORIZED', 'Sign in first'))
  await expect(exportCommissions('en')).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  expect(deps.account).not.toHaveBeenCalled()
})
it.each(['pending', 'rejected', 'suspended', 'banned'])('limits %s members to their status screen', async (status) => {
  deps.enabled.mockResolvedValue(true)
  deps.user.mockResolvedValue({ id: 'applicant', verified: true })
  deps.account.mockResolvedValue({ status })
  const props = { search: Promise.resolve({ view: 'commissions' }) }
  await expect(PartnerScreen(props)).rejects.toMatchObject({ digest: expect.stringContaining('/zh/partners/join;') })
  await expect(exportCommissions('en')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  const screen = await EnrollmentScreen(props)
  expect(screen.props.account.status).toBe(status)
  expect(deps.settings).not.toHaveBeenCalled()
})
it('opens the form for a rejected applicant only while an admin grant is available', async () => {
  deps.user.mockResolvedValue({ id: 'applicant', verified: true })
  const props = { search: Promise.resolve({}), mode: 'apply' as const }
  deps.account.mockResolvedValue({ status: 'rejected', reapply_allowed: false })
  expect((await EnrollmentScreen(props)).props.account.status).toBe('rejected')
  deps.account.mockResolvedValue({ status: 'rejected', reapply_allowed: true })
  expect((await EnrollmentScreen(props)).props.session.id).toBe('applicant')
})
it('routes an active affiliate to their dashboard even on a team invitation', async () => {
  deps.enabled.mockResolvedValue(true)
  deps.user.mockResolvedValue({ id: 'member', verified: true })
  deps.account.mockResolvedValue({ status: 'active' })
  const props = { search: Promise.resolve({ by: 'qa-anna' }) }
  await expect(EnrollmentScreen(props)).rejects.toMatchObject({ digest: expect.stringContaining('/zh/partners;') })
  await expect(PartnerScreen(props)).resolves.toBeDefined()
})
it.each([null, { id: 'unverified', verified: false }])('keeps an unverified session out of the dashboard', async (user) => {
  deps.enabled.mockResolvedValue(true)
  deps.user.mockResolvedValue(user)
  await expect(PartnerScreen({ search: Promise.resolve({}) })).rejects.toMatchObject({
    digest: expect.stringContaining('/zh/partners/join;'),
  })
  expect(deps.account).not.toHaveBeenCalled()
})

it('sends the program page to the application only through a signed-in account', async () => {
  deps.enabled.mockResolvedValue(true)
  deps.user.mockResolvedValue(null)
  const intro = await EnrollmentScreen({ search: Promise.resolve({ by: 'qa-team' }) })
  expect(intro.props.children.props).toMatchObject({ signedIn: false, parent: 'qa-team' })
  const page = await EnrollmentScreen({ search: Promise.resolve({ by: 'qa-team' }), mode: 'apply' })
  expect(page.props).toMatchObject({ session: null, parent: 'qa-team' })
  expect(deps.account).not.toHaveBeenCalled()
})

it.each([
  ['none', false],
  ['any_paid', true],
  ['pro', true],
] as const)('consults payment history only when enrollment requires it (%s)', async (level, needsHistory) => {
  const { ApplicationForm } = await import('./application-page')
  const { ApplicationFields } = await import('./application-fields')
  deps.canApply.mockResolvedValue(false)
  deps.terms.mockResolvedValue('body')
  const form = await ApplicationForm({
    session: { id: 'test-user', email: 'a@example.com', phone: null, role: 'user', verified: true, banned: false, locale: null, onboarding: { wishlistSeen: false, wishlistHintSeen: false } },
    parent: 'qa-team',
    settings: { terms_version: '1', apply_min_level: level },
  })
  expect(deps.canApply).toHaveBeenCalledTimes(needsHistory ? 1 : 0)
  expect(form.type === ApplicationFields).toBe(!needsHistory)
})

it('sends an org affiliate account and any org member to the enterprise view, never the personal program', async () => {
  deps.enabled.mockResolvedValue(true)
  deps.user.mockResolvedValue({ id: 'owner', verified: true })
  deps.account.mockResolvedValue({ status: 'active', org_id: '00000000-0000-4000-8000-000000000001' })
  const props = { search: Promise.resolve({}) }
  const enterprise = { digest: expect.stringContaining('/zh/partners/enterprise;') }
  await expect(PartnerScreen(props)).rejects.toMatchObject(enterprise)
  await expect(EnrollmentScreen({ ...props, mode: 'apply' })).rejects.toMatchObject(enterprise)
  deps.account.mockResolvedValue(null)
  deps.orgMember.mockResolvedValue(true)
  await expect(EnrollmentScreen({ ...props, mode: 'apply' })).rejects.toMatchObject(enterprise)
  await expect(EnrollmentScreen(props)).rejects.toMatchObject(enterprise)
  // The org's owner account gets the dashboard (card E4); a plain member goes to their card on /account.
  const search = Promise.resolve({})
  await expect(EnterpriseScreen({ search })).rejects.toMatchObject({ digest: expect.stringContaining('/zh/account;') })
  deps.orgMember.mockResolvedValue(false)
  await expect(EnterpriseScreen({ search })).rejects.toMatchObject({ digest: expect.stringContaining('/zh/partners/join;') })
})
it('shows the personal-style dashboard to an org account and keeps the view when /partners hands over', async () => {
  deps.enabled.mockResolvedValue(true)
  deps.user.mockResolvedValue({ id: 'owner', verified: true })
  deps.account.mockResolvedValue({ status: 'active', org_id: '00000000-0000-4000-8000-000000000001', slug: 'acme', team_enabled: false })
  const screen = await EnterpriseScreen({ search: Promise.resolve({ view: 'payouts' }) })
  // Inside the enterprise area's shared frame (Owner 2026-11-22), on its 企业联盟 section. The
  // frame's header is the page's own, in the prerendered shell (EnterpriseScreenHeader).
  expect(screen.props).toMatchObject({ current: 'affiliate', affiliate: true, headless: true })
  expect(screen.props.children.props.className).toContain('af-embed')
  expect(screen.props.children.props.children.props.query.view).toBe('payouts')
  await expect(PartnerScreen({ search: Promise.resolve({ view: 'payouts', cursor: 'abc' }) })).rejects.toMatchObject({
    digest: expect.stringContaining('/zh/partners/enterprise?view=payouts&cursor=abc;'),
  })
})

it('puts the enterprise header in the shell and streams only the org name into it', async () => {
  deps.enabled.mockResolvedValue(true)
  deps.user.mockResolvedValue({ id: 'owner', verified: true })
  deps.account.mockResolvedValue({ status: 'active', org_id: '00000000-0000-4000-8000-000000000001', slug: 'acme', team_enabled: false })
  const header = EnterpriseScreenHeader()
  expect(header.props).toMatchObject({ intro: 'affiliateIntro' })
  // The name sits in its own Suspense hole, a one-line placeholder until it arrives.
  const hole = header.props.orgName
  expect(hole.props.fallback).toBe('\u00a0')
  expect(await hole.props.children.type()).toBe('Acme Studio')
  // Someone who is not an org account is still sent away from there.
  deps.account.mockResolvedValue(null)
  deps.orgMember.mockResolvedValue(false)
  await expect(hole.props.children.type()).rejects.toMatchObject({ digest: expect.stringContaining('/zh/partners/join;') })
})

it('starts the enterprise overview reads with the account, and only for the overview', async () => {
  const org = '00000000-0000-4000-8000-000000000001'
  deps.enabled.mockResolvedValue(true)
  deps.user.mockResolvedValue({ id: 'owner', verified: true })
  deps.account.mockResolvedValue({ status: 'active', org_id: org, slug: 'acme', team_enabled: false })
  await EnterpriseScreen({ search: Promise.resolve({}) })
  expect(deps.settings).toHaveBeenCalled()
  expect(deps.summary).toHaveBeenCalledWith('owner')
  expect(deps.fees).toHaveBeenCalledWith('owner')
  expect(deps.promo).toHaveBeenCalledWith(org)
  vi.clearAllMocks()
  await EnterpriseScreen({ search: Promise.resolve({ view: 'payouts' }) })
  expect(deps.summary).not.toHaveBeenCalled()
  expect(deps.promo).not.toHaveBeenCalled()
})
it('answers 404 for a closed program before a failed session check, and leaves no unhandled read', async () => {
  deps.enabled.mockResolvedValue(false)
  deps.user.mockRejectedValue(new AppError('AUTH_UNAVAILABLE', 'down'))
  deps.settings.mockRejectedValue(new AppError('INTERNAL', 'down'))
  await expect(EnterpriseScreen({ search: Promise.resolve({}) })).rejects.toMatchObject({ digest: expect.stringContaining('404') })
  deps.enabled.mockResolvedValue(true)
  await expect(EnterpriseScreen({ search: Promise.resolve({}) })).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE' })
})
