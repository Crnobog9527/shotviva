import Link from 'next/link'
import type { Metadata } from 'next'
import type { SupabaseClient } from '@supabase/supabase-js'

import { AdminPage } from '@/core/admin'
import { isAffiliateEnabled } from '@/core/affiliate/feature'
import { countOrgSetups, filterOrgs, listOrgs, listPackages, listPaymentAccounts, loadPickerUser, ORGS_COPY as COPY, parseOrgSetup, parseOrgSort, sortOrgs, type OrgSort } from '@/core/admin/orgs'
import { CreateOrgForm, OrgSearch, OrgTable, OrgTypeChips, PackageEditor, PaymentAccounts } from '@/core/admin/orgs-ui'
import { createAdminSupabase, requireAdmin } from '@/core/auth'
import { cn } from '@/core/ui/cn'

import { createOrgAction, savePackageAction, savePaymentAccountAction, searchUsersAction } from './actions'
import { PayoutsTab, PromoTab } from './promo-tab'

export const instant = false
export const metadata: Metadata = { title: COPY.title }

const TAB = 'inline-flex min-h-11 shrink-0 items-center rounded-md px-4 text-sm font-medium whitespace-nowrap'
const TABS = [
  { key: 'orgs', href: '/admin/orgs', label: COPY.tabOrgs },
  { key: 'promo', href: '/admin/orgs?tab=promo', label: COPY.tabPromo },
  { key: 'payouts', href: '/admin/orgs?tab=payouts', label: COPY.tabPayouts },
  { key: 'packages', href: '/admin/orgs?tab=packages', label: COPY.tabPackages },
  { key: 'payment', href: '/admin/orgs?tab=payment', label: COPY.tabPayment },
] as const

type ListProps = { db: SupabaseClient; owner: string | undefined; q: string; sort: OrgSort; type: unknown }

// The 企业 tab: creation, the search, the kind chips with their counts over what the search found,
// and the table of the kind picked (?type=).
async function OrgList({ db, owner, q, sort, type }: ListProps) {
  // ?owner=<user id>: opened from a user's dossier with that account filled in as the owner.
  const [initialOwner, found, programOn] = await Promise.all([owner ? loadPickerUser(db, owner) : null, listOrgs(db, q), isAffiliateEnabled()])
  const setup = parseOrgSetup(type)
  return (
    <>
      <CreateOrgForm key={initialOwner?.id ?? 'new'} create={createOrgAction} search={searchUsersAction} initialOwner={initialOwner} ownerMissing={Boolean(owner) && !initialOwner} />
      <OrgSearch q={q} type={setup} />
      {found.length > 0 ? <OrgTypeChips counts={countOrgSetups(found)} current={setup} q={q} sort={sort} /> : null}
      <OrgTable orgs={sortOrgs(filterOrgs(found, setup), sort)} searching={q.trim() !== ''} sort={sort} q={q} type={found.length > 0 ? setup : null} programOn={programOn} />
    </>
  )
}

async function TabBody({ tab, search, ...list }: ListProps & { tab: string; search: Record<string, string | string[] | undefined> }) {
  if (tab === 'promo') return <PromoTab search={search} />
  if (tab === 'payouts') return <PayoutsTab search={search} />
  if (tab === 'payment') return <PaymentAccounts accounts={await listPaymentAccounts(list.db)} save={savePaymentAccountAction} />
  if (tab === 'packages') return <PackageEditor packages={await listPackages(list.db)} save={savePackageAction} />
  return <OrgList {...list} />
}

// 企业客户 (ARCHITECTURE §6.5, card E3): the list and creation, the 「套餐」tab and the 「收款账户」tab.
export default async function OrgsPage({ searchParams }: PageProps<'/[locale]/admin/orgs'>) {
  await requireAdmin()
  const search = await searchParams
  const { tab, owner, q, sort, type } = search
  const current = TABS.find((t) => t.key === tab)?.key ?? 'orgs'
  return (
    <AdminPage title={COPY.title}>
      <nav className="flex gap-1 overflow-x-auto border-b border-border" aria-label={COPY.title}>
        {TABS.map((t) => (
          <Link key={t.key} href={t.href} aria-current={t.key === current ? 'page' : undefined} className={cn(TAB, t.key === current ? 'bg-accent' : 'text-muted-foreground')}>{t.label}</Link>
        ))}
      </nav>
      <TabBody tab={current} search={search} db={createAdminSupabase()} owner={typeof owner === 'string' ? owner : undefined} q={typeof q === 'string' ? q : ''} sort={parseOrgSort(sort)} type={type} />
    </AdminPage>
  )
}
