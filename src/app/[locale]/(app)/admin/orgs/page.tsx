import Link from 'next/link'
import type { Metadata } from 'next'
import type { SupabaseClient } from '@supabase/supabase-js'

import { AdminPage } from '@/core/admin'
import { countOrgSetups, filterOrgs, listOrgs, listPackages, listPaymentAccounts, loadPickerUser, ORGS_COPY as COPY, parseOrgSetup, parseOrgSort, sortOrgs, type OrgSort } from '@/core/admin/orgs'
import { CreateOrgForm, OrgSearch, OrgTable, OrgTypeChips, PackageEditor, PaymentAccounts } from '@/core/admin/orgs-ui'
import { createAdminSupabase, requireAdmin } from '@/core/auth'
import { cn } from '@/core/ui/cn'

import { createOrgAction, savePackageAction, savePaymentAccountAction, searchUsersAction } from './actions'

export const instant = false
export const metadata: Metadata = { title: COPY.title }

const TAB = 'inline-flex min-h-11 items-center rounded-md px-4 text-sm font-medium'
const TABS = [
  { key: 'orgs', href: '/admin/orgs', label: COPY.tabOrgs },
  { key: 'packages', href: '/admin/orgs?tab=packages', label: COPY.tabPackages },
  { key: 'payment', href: '/admin/orgs?tab=payment', label: COPY.tabPayment },
] as const

type ListProps = { db: SupabaseClient; owner: string | undefined; q: string; sort: OrgSort; type: unknown }

// The 企业 tab: creation, the search, the kind chips with their counts over what the search found,
// and the table of the kind picked (?type=).
async function OrgList({ db, owner, q, sort, type }: ListProps) {
  // ?owner=<user id>: opened from a user's dossier with that account filled in as the owner.
  const [initialOwner, found] = await Promise.all([owner ? loadPickerUser(db, owner) : null, listOrgs(db, q)])
  const setup = parseOrgSetup(type)
  return (
    <>
      <CreateOrgForm key={initialOwner?.id ?? 'new'} create={createOrgAction} search={searchUsersAction} initialOwner={initialOwner} ownerMissing={Boolean(owner) && !initialOwner} />
      <OrgSearch q={q} type={setup} />
      {found.length > 0 ? <OrgTypeChips counts={countOrgSetups(found)} current={setup} q={q} sort={sort} /> : null}
      <OrgTable orgs={sortOrgs(filterOrgs(found, setup), sort)} searching={q.trim() !== ''} sort={sort} q={q} type={found.length > 0 ? setup : null} />
    </>
  )
}

async function TabBody({ tab, ...list }: ListProps & { tab: string }) {
  if (tab === 'payment') return <PaymentAccounts accounts={await listPaymentAccounts(list.db)} save={savePaymentAccountAction} />
  if (tab === 'packages') return <PackageEditor packages={await listPackages(list.db)} save={savePackageAction} />
  return <OrgList {...list} />
}

// 企业客户 (ARCHITECTURE §6.5, card E3): the list and creation, the 「套餐」tab and the 「收款账户」tab.
export default async function OrgsPage({ searchParams }: PageProps<'/[locale]/admin/orgs'>) {
  await requireAdmin()
  const { tab, owner, q, sort, type } = await searchParams
  const current = TABS.find((t) => t.key === tab)?.key ?? 'orgs'
  return (
    <AdminPage title={COPY.title}>
      <nav className="flex gap-1 border-b border-border" aria-label={COPY.title}>
        {TABS.map((t) => (
          <Link key={t.key} href={t.href} aria-current={t.key === current ? 'page' : undefined} className={cn(TAB, t.key === current ? 'bg-accent' : 'text-muted-foreground')}>{t.label}</Link>
        ))}
      </nav>
      <TabBody tab={current} db={createAdminSupabase()} owner={typeof owner === 'string' ? owner : undefined} q={typeof q === 'string' ? q : ''} sort={parseOrgSort(sort)} type={type} />
    </AdminPage>
  )
}
