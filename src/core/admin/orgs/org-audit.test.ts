import { describe, expect, it } from 'vitest'

import { orgAuditClause, orgAuditListQuery, orgAuditPageHref, orgAuditParams } from './org-audit'

const ORG = '8ece6a6e-8a9e-404b-afc5-8408b1ed02d7'

describe('org audit tab', () => {
  it('matches the org by id, plus the grant sheet actions that name it in the reason', () => {
    expect(orgAuditClause(ORG)).toBe(
      `target_id.eq.${ORG},and(action.in.(partner_promo_confirm,partner_promo_reject,partner_promo_void,partner_promo_topup),reason.ilike.*${ORG}*)`,
    )
  })

  it('refuses anything but a uuid', () => {
    expect(() => orgAuditClause('SV-ABC123')).toThrow()
    expect(() => orgAuditClause(`${ORG},user_id.neq.x`)).toThrow()
  })

  it('keeps only the paging from the address', () => {
    expect(orgAuditParams({ tab: 'audit', page: '2', q: 'someone@else', kind: 'credits' })).toEqual({ page: '2', size: undefined })
    expect(orgAuditParams({ size: ['50', '100'] })).toEqual({ page: undefined, size: '50' })
  })

  it('links the full page filtered to the org', () => {
    expect(orgAuditPageHref('SV-ABC123')).toBe('/admin/audit?q=SV-ABC123')
  })

  it('keeps the pager on this tab', () => {
    expect(orgAuditListQuery(1, 30, 30)).toEqual({ tab: 'audit', page: undefined, size: undefined })
    expect(orgAuditListQuery(3, 50, 30)).toEqual({ tab: 'audit', page: '3', size: '50' })
  })
})
