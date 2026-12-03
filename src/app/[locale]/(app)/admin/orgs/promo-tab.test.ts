import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const spies = vi.hoisted(() => ({ enabled: vi.fn(), db: vi.fn(), view: vi.fn(), payouts: vi.fn() }))
vi.mock('@/core/auth', () => ({ createAdminSupabase: spies.db, requireAdmin: vi.fn() }))
vi.mock('next/cache', () => ({ refresh: vi.fn(), updateTag: vi.fn() }))
vi.mock('@/core/affiliate/feature', () => ({ isAffiliateEnabled: spies.enabled }))
vi.mock('@/core/affiliate/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/affiliate/admin')>()),
  PromoView: (props: unknown) => {
    spies.view(props)
    return null
  },
  PayoutsView: (props: unknown) => {
    spies.payouts(props)
    return null
  },
}))
const { PayoutsTab, PromoTab } = await import('./promo-tab')
const { batchPromoAction, saveAffiliate } = await import('../affiliates/actions')

// 企业客户 › 月度发放单 (Owner 2026-12-03): the grant sheets moved here from 联盟营销 with the same
// view, filters and server actions.
describe('org promo tab', () => {
  beforeEach(() => vi.resetAllMocks())

  it('says the program is off and reads no grant data while the affiliate program is disabled', async () => {
    spies.enabled.mockResolvedValue(false)
    const html = renderToStaticMarkup(await PromoTab({ search: { month: 'all' } }))
    expect(html).toContain('联盟营销总开关关着')
    expect(html).toContain('href="/admin/affiliates"')
    expect(html).not.toContain('<form')
    expect(spies.db).not.toHaveBeenCalled()
    expect(spies.view).not.toHaveBeenCalled()
  })

  it('renders the same view with the same two actions and the filters from the address', async () => {
    spies.enabled.mockResolvedValue(true)
    spies.db.mockReturnValue('db')
    renderToStaticMarkup(await PromoTab({ search: { tab: 'promo', month: '2026-11', sheet: 'pending', q: 'QA', page: '2' } }))
    expect(spies.view).toHaveBeenCalledWith({
      db: 'db',
      action: saveAffiliate,
      batch: batchPromoAction,
      filters: expect.objectContaining({ tab: 'promo', month: '2026-11', sheet: 'pending', q: 'QA', page: '2' }),
    })
  })

  it('always reads the address as the promo tab, whatever tab value it carries', async () => {
    spies.enabled.mockResolvedValue(true)
    renderToStaticMarkup(await PromoTab({ search: { tab: 'commissions' } }))
    expect(spies.view).toHaveBeenCalledWith(expect.objectContaining({ filters: expect.objectContaining({ tab: 'promo' }) }))
  })

  it('404s on a malformed filter instead of widening the list', async () => {
    spies.enabled.mockResolvedValue(true)
    await expect(PromoTab({ search: { month: '2026-13' } })).rejects.toMatchObject({ digest: expect.stringMatching(/404/) })
    expect(spies.view).not.toHaveBeenCalled()
  })
})

// 企业客户 › 企业结算单 (Owner 2026-12-03): org accounts' settlement statements only.
describe('org payouts tab', () => {
  beforeEach(() => vi.resetAllMocks())

  it('says the program is off and reads no statement while the affiliate program is disabled', async () => {
    spies.enabled.mockResolvedValue(false)
    const html = renderToStaticMarkup(await PayoutsTab({ search: {} }))
    expect(html).toContain('联盟营销总开关关着')
    expect(spies.db).not.toHaveBeenCalled()
    expect(spies.payouts).not.toHaveBeenCalled()
  })

  it('always lists org statements: the address cannot pick another tab or scope', async () => {
    spies.enabled.mockResolvedValue(true)
    spies.db.mockReturnValue('db')
    renderToStaticMarkup(await PayoutsTab({ search: { tab: 'commissions', scope: 'personal', status: 'due', q: 'QA', period: '2026-12-01' } }))
    expect(spies.payouts).toHaveBeenCalledWith({
      db: 'db',
      action: saveAffiliate,
      filters: expect.objectContaining({ tab: 'payouts', scope: 'org', status: 'due', q: 'QA', period: '2026-12-01' }),
    })
  })

  it('404s on a malformed filter instead of widening the list', async () => {
    spies.enabled.mockResolvedValue(true)
    await expect(PayoutsTab({ search: { period: 'yesterday' } })).rejects.toMatchObject({ digest: expect.stringMatching(/404/) })
    expect(spies.payouts).not.toHaveBeenCalled()
  })
})
