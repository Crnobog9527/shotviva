import { describe, expect, it } from 'vitest'

import { orgAuditListQuery, orgAuditPageHref, orgAuditParams } from './org-audit'

describe('org audit tab', () => {
  it('always filters by the org and keeps only the paging from the address', () => {
    expect(orgAuditParams('SV-ABC123', { tab: 'audit', page: '2', q: 'someone@else', kind: 'credits' })).toEqual({ q: 'SV-ABC123', page: '2', size: undefined })
    expect(orgAuditParams('SV-ABC123', { size: ['50', '100'] })).toEqual({ q: 'SV-ABC123', page: undefined, size: '50' })
  })

  it('links the full page filtered to the org', () => {
    expect(orgAuditPageHref('SV-ABC123')).toBe('/admin/audit?q=SV-ABC123')
  })

  it('keeps the pager on this tab', () => {
    expect(orgAuditListQuery(1, 30, 30)).toEqual({ tab: 'audit', page: undefined, size: undefined })
    expect(orgAuditListQuery(3, 50, 30)).toEqual({ tab: 'audit', page: '3', size: '50' })
  })
})
