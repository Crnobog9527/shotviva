import Link from 'next/link'
import { PAUSED_HOLD, commissionMarks } from './commission-marks'
import { COPY, DOSSIER, STATUS, money, commissionStatus } from './copy'
import { MutationForm, type SaveAction } from './form'
import { payoutAmountHeaders, payoutAmounts } from './payout-amounts'
import { DecidePayout } from './payout-decision'
import { SCOPE_COPY as S } from './payout-scope-copy'
import type { ViewProps } from './members-view'
import { Field, FiltersForm, GridTable, LinkTo, NextPage, Hidden, Select } from './parts'
import { adminPath, href, orgPayoutsPath, type Filters } from './query'
import { FEE_COPY } from './payment-fees-copy'
import { PaymentLink } from './payment-fees-view'
import { commissions, duePayoutCount, payouts, type Commission, type Payout } from './read'
import { PEOPLE_COPY, peopleOn, Person, type Who } from './people'

const cStatus = { ...STATUS, pending: commissionStatus('pending') }
// The enterprise statements (scope 'org') are listed under 企业客户 and filtered by org name; the
// others stay under 联盟营销 and are filtered by member id, as before.
function FilterBar({ f }: { f: Filters }) {
  const payout = f.tab === 'payouts'
  const org = f.scope === 'org'
  return (
    <>
      <FiltersForm tab={f.tab} base={org ? orgPayoutsPath : adminPath}>
        {org ? <Field label={S.orgNameFilter} name="q" defaultValue={f.q} maxLength={120} /> : <Field label={COPY.affiliateId} name="affiliate" defaultValue={f.affiliate} />}
        {org && f.affiliate ? <Hidden name="affiliate" value={f.affiliate} /> : null}
        <Select
          name="status"
          label={COPY.status}
          initial={f.status}
          labels={cStatus}
          all
          values={payout ? ['due', 'paid', 'held', 'void'] : ['pending', 'confirmed', 'on_hold', 'void']}
        />
        <Field name="from" label={COPY.from} type="date" defaultValue={f.from} />
        <Field name="until" label={COPY.until} type="date" defaultValue={f.until} />
        {payout ? (
          <Field name="period" label={COPY.period} type="date" defaultValue={f.period} />
        ) : (
          <Select
            name="flag"
            label={COPY.flag}
            initial={f.flag}
            all
            values={['yes', 'no', 'paused']}
            labels={{ yes: COPY.flaggedOnly, no: COPY.unflagged, paused: PAUSED_HOLD }}
          />
        )}
      </FiltersForm>
      <a className="text-sm text-primary underline" href={href({ ...f, cursor: undefined }, '/api/admin/affiliates/export')}>
        {COPY.csv}
      </a>
    </>
  )
}
function ReviewCommission({ r, action }: { r: Commission; action: SaveAction }) {
  if (r.status === 'void') return null
  return (
    <details>
      <summary className="cursor-pointer">{COPY.complete}</summary>
      <MutationForm action={action} operation="release" label={COPY.save}>
        <Hidden name="commission_id" value={r.id} />
        <Select
          name="decision"
          label={COPY.complete}
          values={r.flags.length && !r.released_by ? ['release', 'void'] : ['void']}
          labels={{ release: COPY.release, void: COPY.void }}
        />
        <Field name="reason" label={COPY.reason} required maxLength={2000} />
      </MutationForm>
    </details>
  )
}
export async function CommissionsView({ db, filters, action }: ViewProps) {
  const list = await commissions(db, filters)
  const who = await peopleOn(db, list.items.map((r) => r.affiliate_user_id))
  return (
    <>
      <FilterBar f={filters} />
      <GridTable
        heads={[
          COPY.payment,
          COPY.date,
          COPY.affiliateId,
          COPY.product,
          COPY.type,
          COPY.amountBeforeTax,
          FEE_COPY.fees,
          FEE_COPY.netBase,
          COPY.pct,
          COPY.commission,
          COPY.status,
          COPY.flag,
          DOSSIER.history,
          COPY.complete,
        ]}
        rows={list.items.map((r) => ({
          key: r.id,
          cells: [
            <PaymentLink key="payment" id={r.payment_id} />,
            r.created_at.slice(0, 10),
            <Person key="member" who={who} id={r.affiliate_user_id}>
              <LinkTo filters={{ tab: 'affiliates', id: r.affiliate_user_id }}>{PEOPLE_COPY.openDossier}</LinkTo>
            </Person>,
            r.product_id,
            r.level === 2 ? COPY.teamBonus : COPY.selfCommission,
            money(r.base_usd),
            r.fee_cents === null ? FEE_COPY.none : money(r.fee_cents),
            r.net_base_usd === null ? '—' : money(r.net_base_usd),
            r.rate_bp / 100 + '%',
            money(r.amount),
            commissionStatus(r.status),
            commissionMarks(r).join('、') || COPY.none,
            <Link key="history" prefetch={false} className="text-primary hover:underline"
              href={href({ tab: 'affiliates', id: r.affiliate_user_id, section: r.level === 2 ? 'bonuses' : 'commissions', commission: r.id }) + '#commission-history'}>
              {DOSSIER.history}
            </Link>,
            <ReviewCommission key="form" r={r} action={action} />,
          ],
        }))}
      />
      <NextPage filters={filters} cursor={list.nextCursor} />
    </>
  )
}
export function snapshotText(r: Payout) {
  const method = String(r.payout_snapshot.payout_method ?? '')
  return [STATUS[method] ?? method, r.payout_snapshot.payout_details].filter(Boolean).join(' · ')
}
function Flags({ r }: { r: Payout }) {
  const list = r.owner?.risks ?? []
  if (!list.length) return COPY.flagsEmpty
  return (
    <>
      <ul>
        {list.map((c) => (
          <li key={c.id}>
            #{c.id} · {c.flags.map((s) => STATUS[s] ?? s).join('、')}
          </li>
        ))}
      </ul>
      <LinkTo filters={{ tab: 'commissions', affiliate: r.affiliate_user_id, flag: 'yes' }}>{COPY.memberFlagged}</LinkTo>
    </>
  )
}
// Who a statement belongs to: the org (linked to its page) for an enterprise account, the member's
// id (linked to the dossier) for a personal one. The org and its name come embedded in the row.
function Owner({ r, who }: { r: Payout; who: Who }) {
  const orgId = r.account?.org_id
  if (orgId) return <Link className="text-primary hover:underline" href={`/admin/orgs/${orgId}`}>{r.account?.org?.name ?? orgId}</Link>
  return (
    <Person who={who} id={r.affiliate_user_id}>
      <LinkTo filters={{ tab: 'affiliates', id: r.affiliate_user_id }}>{PEOPLE_COPY.openDossier}</LinkTo>
    </Person>
  )
}
// What sits above the list. The enterprise list says when it is narrowed to one account (a link
// from that org's page) and how to see them all; the personal list says how many enterprise
// statements are waiting elsewhere, because the 待打款 figures that lead here count both kinds.
async function ScopeNote({ db, f }: { db: ViewProps['db']; f: Filters }) {
  if (f.scope === 'org') {
    return (
      <p className="text-sm text-muted-foreground">
        {S.orgIntro}
        {f.affiliate ? <>{' '}{S.oneAccount}{' '}<Link className="text-primary hover:underline" href={href({ tab: 'payouts' }, orgPayoutsPath)}>{S.allOrgs}</Link></> : null}
      </p>
    )
  }
  if (f.scope !== 'personal') return null
  const due = await duePayoutCount(db, 'org')
  return (
    <p className="text-sm text-muted-foreground">
      {S.personalNote}
      {due > 0 ? <>{' '}<Link className="text-primary hover:underline" href={href({ tab: 'payouts', status: 'due' }, orgPayoutsPath)}>{S.orgDue(due)}</Link></> : null}
    </p>
  )
}
// One view for both lists (Owner 2026-12-03): filters.scope 'org' is 企业客户 › 企业结算单,
// 'personal' is 联盟营销 › 结算单. Same rows, same DecidePayout forms and the same action.
export async function PayoutsView({ db, filters, action }: ViewProps) {
  const org = filters.scope === 'org'
  const list = await payouts(db, filters, true)
  const who = await peopleOn(db, list.items.filter((r) => !r.account?.org_id).map((r) => r.affiliate_user_id))
  return (
    <>
      <ScopeNote db={db} f={filters} />
      <FilterBar f={filters} />
      <GridTable
        heads={[COPY.period, org ? S.orgName : COPY.affiliateId, ...payoutAmountHeaders, COPY.status, COPY.payoutSnapshot, COPY.flag, COPY.complete]}
        rows={list.items.map((r) => ({
          key: r.id,
          cells: [
            r.period,
            <Owner key="member" r={r} who={who} />,
            ...payoutAmounts(r, money, '—'),
            STATUS[r.status],
            snapshotText(r),
            <Flags key="risk" r={r} />,
            <DecidePayout key="form" r={r} action={action} />,
          ],
        }))}
      />
      <NextPage filters={filters} cursor={list.nextCursor} base={org ? orgPayoutsPath : adminPath} />
    </>
  )
}
