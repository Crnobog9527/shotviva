import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { UserLink } from '@/core/admin/users-ui'
import { Badge } from '@/core/ui/badge'
import { ConsumerReferral } from './consumer-referral'
import { COPY, DOSSIER } from './copy'
import { CreateMember } from './create-member'
import { DirectoryTable, DossierMetrics } from './dossier-directory'
import { dossier, dossiers } from './dossier-read'
import { ProfileFacts } from './dossier-profile'
import { peopleOn } from './people'
import { DossierSections } from './dossier-sections'
import { enrollmentLabel } from './enrollment'
import type { SaveAction } from './form'
import { AnnotateMember } from './member-annotate'
import { DecideMember, MembershipSwitch, ReopenApplication, SetMember } from './member-forms'
import { Field, FiltersForm, LinkTo, NextPage, Select } from './parts'
import { SCOPE_COPY } from './payout-scope-copy'
import { href, orgPayoutsPath, type Filters } from './query'

// latestTerms: the newest published affiliate terms version (site content), for the fee go-live card.
export type ViewProps = { db: SupabaseClient; filters: Filters; action: SaveAction; latestTerms?: string }
export type DossierProps = ViewProps & { actor: string; id: string }

export async function MembersView(props: ViewProps & { actor: string }) {
  const { db, actor, filters } = props
  if (filters.id && filters.q) redirect(href(filters))
  if (filters.id) return <MemberView {...props} id={filters.id} />
  const review = filters.tab === 'applications' ? filters.review ?? 'pending' : undefined
  const page = await dossiers(db, actor, { query: filters.q, cursor: filters.cursor, review })
  const who = await peopleOn(db, page.items.map((r) => r.user_id))
  return (
    <>
      {filters.tab === 'affiliates' && <CreateMember />}
      <FiltersForm tab={filters.tab}>
        {review && <Select label={COPY.status} name="review" initial={review} values={['pending', 'rejected']} />}
        <Field label={COPY.search} placeholder={COPY.searchHint} name="q" className="w-80 max-w-full" defaultValue={filters.q} />
      </FiltersForm>
      <p className="text-xs text-muted-foreground">{DOSSIER.definitions}</p>
      <DirectoryTable items={page.items} filters={filters} who={who} />
      <NextPage filters={filters} cursor={page.nextCursor} />
    </>
  )
}

async function MemberView(props: DossierProps) {
  const { db, actor, action, id, filters } = props
  const member = await dossier(db, actor, id)
  if (!member) return <p>{COPY.noAffiliate}</p>
  const who = await peopleOn(db, [member.user_id, member.approved_by, member.parent_user_id])
  return (
    <>
      <LinkTo filters={{ tab: filters.tab, review: filters.review }}>{COPY.previous}</LinkTo>
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold">{member.admin_label || member.name || DOSSIER.unnamed}</h2>
        <span className="font-mono text-sm text-muted-foreground">{member.slug}</span>
        <Badge variant="outline">{enrollmentLabel(member)}</Badge>
        <UserLink userId={member.user_id} className="ml-auto rounded-md border px-3 py-1.5 text-sm hover:bg-muted">
          {DOSSIER.manageAccount}
        </UserLink>
      </header>
      <DossierMetrics row={member} />
      <ProfileFacts member={member} who={who} />
      <AnnotateMember member={member} action={action} />
      {member.status === 'pending' && <DecideMember member={member} action={action} />}
      {member.status === 'rejected' && <ReopenApplication member={member} action={action} />}
      <MembershipSwitch member={member} action={action} />
      {['active', 'suspended', 'banned'].includes(member.status) && (
        <details className="rounded-md border bg-card p-4">
          <summary className="cursor-pointer font-medium">{DOSSIER.manage}</summary>
          <div className="mt-4 grid gap-3">
            {member.status === 'active' && <ConsumerReferral slug={member.slug} />}
            <SetMember member={member} rates={member.rates} action={action} orgL2Defaults={member.org_l2_defaults ?? undefined} />
            <div className="flex gap-4">
              <LinkTo filters={{ tab: 'commissions', affiliate: id }}>{COPY.commissions}</LinkTo>
              <LinkTo filters={{ tab: 'commissions', affiliate: id, flag: 'yes' }}>{COPY.flagged}</LinkTo>
              {member.is_org ? (
                <Link href={href({ tab: 'payouts', affiliate: id }, orgPayoutsPath)} className="text-primary hover:underline">{SCOPE_COPY.memberPayouts}</Link>
              ) : (
                <LinkTo filters={{ tab: 'payouts', affiliate: id }}>{COPY.payouts}</LinkTo>
              )}
            </div>
          </div>
        </details>
      )}
      <DossierSections {...props} />
    </>
  )
}
