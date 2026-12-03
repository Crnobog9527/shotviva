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
import { commissions, orgAccounts, payouts, type Commission, type OrgAccount, type Payout } from './read'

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
            <LinkTo key="member" filters={{ tab: 'affiliates', id: r.affiliate_user_id }}>
              {r.affiliate_user_id}
            </LinkTo>,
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
// Who a statement belongs to: the org (linked to its page) on the enterprise list, the member's
// id (linked to the dossier) on the personal one.
function Owner({ r, orgs }: { r: Payout; orgs: Map<string, OrgAccount> | null }) {
  const org = orgs?.get(r.affiliate_user_id)
  if (org) return <Link className="text-primary hover:underline" href={`/admin/orgs/${org.orgId}`}>{org.name}</Link>
  return <LinkTo filters={{ tab: 'affiliates', id: r.affiliate_user_id }}>{r.affiliate_user_id}</LinkTo>
}
// One view for both lists (Owner 2026-12-03): filters.scope 'org' is 企业客户 › 企业结算单,
// 'personal' is 联盟营销 › 结算单. Same rows, same DecidePayout forms and the same action.
export async function PayoutsView({ db, filters, action }: ViewProps) {
  const org = filters.scope === 'org'
  const [list, accounts] = await Promise.all([payouts(db, filters, true), org ? orgAccounts(db) : null])
  const orgs = accounts ? new Map(accounts.map((a) => [a.userId, a])) : null
  return (
    <>
      <p className="text-sm text-muted-foreground">{org ? S.orgIntro : filters.scope === 'personal' ? S.personalNote : null}</p>
      <FilterBar f={filters} />
      <GridTable
        heads={[COPY.period, org ? S.orgName : COPY.affiliateId, ...payoutAmountHeaders, COPY.status, COPY.payoutSnapshot, COPY.flag, COPY.complete]}
        rows={list.items.map((r) => ({
          key: r.id,
          cells: [
            r.period,
            <Owner key="member" r={r} orgs={orgs} />,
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
