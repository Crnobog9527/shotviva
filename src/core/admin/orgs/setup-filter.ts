import { orgSetup, type OrgSetup } from '@/core/org/ui/org-setup'

import type { OrgListItem, OrgRow } from './types'

// What an org has switched on (Owner 2026-11-28): the workspace (orgs.status 'active'), the
// enterprise affiliate program (orgs.affiliate_enabled), both, or neither. The list labels each
// org with it and can show one kind at a time (Owner 2026-12-03).
export const ORG_SETUPS = ['both', 'workspace', 'affiliate', 'off'] as const satisfies readonly OrgSetup[]

export function setupOf(org: Pick<OrgRow, 'status' | 'affiliateEnabled'>): OrgSetup {
  return orgSetup(org.status, org.affiliateEnabled)
}

// ?type=: anything else, or nothing, means every org.
export function parseOrgSetup(value: unknown): OrgSetup | null {
  return ORG_SETUPS.find((setup) => setup === value) ?? null
}

// Like the sort (pools.ts), this runs on the at most 500 rows already read.
export function filterOrgs(orgs: OrgListItem[], setup: OrgSetup | null): OrgListItem[] {
  return setup ? orgs.filter((org) => setupOf(org) === setup) : orgs
}

export type OrgSetupCounts = Record<OrgSetup, number> & { all: number }

export function countOrgSetups(orgs: readonly OrgListItem[]): OrgSetupCounts {
  const counts: OrgSetupCounts = { all: orgs.length, both: 0, workspace: 0, affiliate: 0, off: 0 }
  for (const org of orgs) counts[setupOf(org)] += 1
  return counts
}

// The list's address for a search, a kind and a sort; defaults are left out so links stay short.
export function orgListHref({ q = '', type = null, sort = 'created' }: { q?: string; type?: OrgSetup | null; sort?: string }): string {
  const search = new URLSearchParams()
  if (q) search.set('q', q)
  if (type) search.set('type', type)
  if (sort !== 'created') search.set('sort', sort)
  const query = search.toString()
  return query ? `/admin/orgs?${query}` : '/admin/orgs'
}
