import { describe, expect, it } from 'vitest'

import { countOrgSetups, filterOrgs, orgListHref, parseOrgSetup, setupOf } from './setup-filter'
import type { OrgListItem } from './types'

const org = (id: string, status: 'active' | 'suspended', affiliateEnabled: boolean) => ({ id, status, affiliateEnabled }) as OrgListItem

const ORGS = [org('a', 'active', true), org('b', 'active', false), org('c', 'suspended', true), org('d', 'suspended', false), org('e', 'active', false)]

describe('org list kinds (Owner 2026-12-03)', () => {
  it('names what each org has switched on', () => {
    expect(ORGS.map(setupOf)).toEqual(['both', 'workspace', 'affiliate', 'off', 'workspace'])
  })

  it('counts every org in exactly one kind', () => {
    const counts = countOrgSetups(ORGS)
    expect(counts).toEqual({ all: 5, both: 1, workspace: 2, affiliate: 1, off: 1 })
    expect(counts.both + counts.workspace + counts.affiliate + counts.off).toBe(counts.all)
  })

  it('shows one kind, or every org when none is picked', () => {
    expect(filterOrgs(ORGS, 'workspace').map((o) => o.id)).toEqual(['b', 'e'])
    expect(filterOrgs(ORGS, 'affiliate').map((o) => o.id)).toEqual(['c'])
    expect(filterOrgs(ORGS, null)).toBe(ORGS)
  })

  it('reads ?type= and ignores anything else', () => {
    expect(parseOrgSetup('both')).toBe('both')
    expect(parseOrgSetup('off')).toBe('off')
    expect(parseOrgSetup('all')).toBeNull()
    expect(parseOrgSetup(['both'])).toBeNull()
    expect(parseOrgSetup(undefined)).toBeNull()
  })

  it('keeps the search, the kind and the sort in the address, without the defaults', () => {
    expect(orgListHref({})).toBe('/admin/orgs')
    expect(orgListHref({ q: 'QA 企业', type: 'both', sort: 'paid' })).toBe('/admin/orgs?q=QA+%E4%BC%81%E4%B8%9A&type=both&sort=paid')
    expect(orgListHref({ type: 'off', sort: 'created' })).toBe('/admin/orgs?type=off')
  })
})
