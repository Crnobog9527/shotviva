import type { ReactNode } from 'react'
import { formatBeijing } from '@/core/admin/shell'
import { countryName } from '../partners/application-options'
import { COPY, DOSSIER, STATUS } from './copy'
import type { DossierDetail } from './dossier-read'
import { LinkTo } from './parts'
import { PEOPLE_COPY, Person, type Who } from './people'

type Fact = readonly [string, ReactNode]

function Facts({ title, rows }: { title: string; rows: Fact[] }) {
  return (
    <section className="min-w-0 rounded-md border p-4">
      <h3 className="mb-3 font-medium">{title}</h3>
      <dl className="grid gap-3 text-sm">
        {rows.map(([key, value]) => (
          <div key={key} className="grid gap-1">
            <dt className="text-xs text-muted-foreground">{key}</dt>
            <dd className="break-words whitespace-pre-line">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function stored(value: unknown, choices?: Record<string, string>) {
  if (typeof value !== 'string') return null
  return choices?.[value] ?? value
}

function withOrgTag(m: DossierDetail) {
  return m.is_org ? `${m.name ?? ''} · ${DOSSIER.orgTag}` : m.name
}

// The direct upline, with a way to their own dossier.
function Upline({ who, id }: { who: Who; id: string | null }) {
  if (!id) return null
  return (
    <Person who={who} id={id}>
      <LinkTo filters={{ tab: 'affiliates', id }}>{PEOPLE_COPY.openDossier}</LinkTo>
    </Person>
  )
}

export function ProfileFacts({ member: m, who }: { member: DossierDetail; who: Who }) {
  const app = m.application ?? {}
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Facts title={DOSSIER.accountProfile} rows={[
        [COPY.name, withOrgTag(m)], [DOSSIER.adminLabel, m.admin_label], [DOSSIER.email, m.email], [DOSSIER.phone, m.phone], [COPY.account, <Person key="account" who={who} id={m.user_id} />],
        [DOSSIER.registered, formatBeijing(m.registered_at)], [DOSSIER.enrolled, formatBeijing(m.created_at)],
        [DOSSIER.approved, formatBeijing(m.approved_at)], [DOSSIER.approvedBy, m.approved_by && <Person who={who} id={m.approved_by} />],
        [DOSSIER.parent, <Upline key="parent" who={who} id={m.parent_user_id} />],
      ]} />
      <Facts title={COPY.applicant} rows={[
        [COPY.country, m.country && countryName(m.country, 'zh')],
        [COPY.channelType, stored(app.channel_type, COPY.channelTypes)], [COPY.channels, stored(app.channel)],
        [COPY.otherChannels, stored(app.other_channels)], [COPY.audience, stored(app.audience, COPY.audienceRanges)],
        [COPY.plan, stored(app.plan)], [COPY.contact, stored(app.contact)],
        ...(m.reject_reason ? [[COPY.reason, m.reject_reason] as const] : []),
        ...(m.admin_note ? [[DOSSIER.adminNote, m.admin_note] as const] : []),
      ]} />
      <Facts title={DOSSIER.payoutProfile} rows={[
        [COPY.payoutMethod, m.payout_method && (STATUS[m.payout_method] ?? m.payout_method)], [COPY.payoutDetails, m.payout_details],
        [COPY.tax, m.us_person === null ? null : m.us_person ? COPY.yes : COPY.no], [COPY.termsVersion, m.terms_version],
        [COPY.agreed, formatBeijing(m.terms_accepted_at)],
      ]} />
    </div>
  )
}
