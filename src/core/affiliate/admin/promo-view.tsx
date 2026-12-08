import Link from 'next/link'
import { formatBeijing } from '@/core/admin/shell'
import { MutationForm } from './form'
import type { ViewProps } from './members-view'
import { GridTable, Hidden, Section } from './parts'
import { PROMO_COPY as P } from './promo-copy'
import { BATCH_COPY as B } from './promo-batch-copy'
import { PromoFilters, PromoPager } from './promo-filters'
import { promoListFilter, promoMonthSheets, promoSheetList, type PromoListPage } from './promo-list-read'
import { pendingPromoCount, promoPartners, type PromoPartner, type PromoSheet } from './promo-read'
import { PromoSheetDetail } from './promo-sheet'
import { PromoTable } from './promo-table/promo-table'
import type { BatchAction, PromoRow } from './promo-table/types'
import { currentPeriod, promoTopups, topupsOf, type PromoTopup } from './promo-topup-read'
import { PromoTopups } from './promo-topups-view'
import { href, promoPath } from './query'
import { peopleOn, type Who } from './people'

// 企业客户 › 月度发放单 (ARCHITECTURE §6.5 渠道商推广积分; under 联盟营销 until 2026-12-03): the pending notice, "generate now", the
// monthly sheets as a filtered table with batch confirm / void, the ad-hoc top-ups per partner and
// the channel partner switch per org.

export type PromoViewProps = ViewProps & { batch: BatchAction }

function Partners({ partners, action }: { partners: PromoPartner[]; action: ViewProps['action'] }) {
  return (
    <Section title={P.partners}>
      <p className="text-sm text-muted-foreground">{P.partnersHint}</p>
      {partners.length === 0 ? (
        <p className="rounded border border-dashed p-4 text-muted-foreground">{P.noPartners}</p>
      ) : (
        <GridTable
          heads={[P.orgCol, P.partnerCol, '']}
          rows={partners.map((o) => ({
            key: o.id,
            cells: [
              o.status === 'active' ? o.name : o.name + P.suspended,
              o.promo_partner ? P.isPartner : P.notPartner,
              <MutationForm key="f" action={action} operation="promoPartner" label={o.promo_partner ? P.markOff : P.markOn} destructive={o.promo_partner}>
                <Hidden name="org_id" value={o.id} />
                <Hidden name="on" value={String(!o.promo_partner)} />
              </MutationForm>,
            ],
          }))}
        />
      )}
    </Section>
  )
}

// What can still be done to a sheet: the same tests the single-sheet card uses.
function rowState(s: PromoSheet, now: Date) {
  return {
    state: s.voided_at ? 'voided' : s.status,
    open: s.status === 'pending' && new Date(s.expires_at) > now,
    voidable: s.status === 'granted' && !s.voided_at && s.expired_credits === null,
  }
}

function toRow(s: PromoSheet, topups: PromoTopup[], action: ViewProps['action'], now: Date, who: Who): PromoRow {
  return {
    id: s.id, fingerprint: s.fingerprint, org: s.orgs?.name ?? s.org_id.slice(0, 8), period: s.period,
    ...rowState(s, now),
    base: s.base, bonus: s.bonus, clawback: s.clawback_applied, carry: s.clawback_owed - s.clawback_applied, total: s.total,
    expires: formatBeijing(s.expires_at) ?? '—',
    time: formatBeijing(s.voided_at ?? s.decided_at ?? s.computed_at) ?? '—',
    detail: <PromoSheetDetail sheet={s} topups={topupsOf(topups, s.org_id, s.period).sum} action={action} now={now} who={who} />,
  }
}

// The table stays mounted when the filtered set is empty: a batch that empties it (e.g. confirming
// every 待确认 sheet) must keep its result dialog open after the refresh.
function Sheets({ list, rows, batch }: { list: PromoListPage; rows: PromoRow[]; batch: BatchAction }) {
  const t = list.totals
  return (
    <>
      {rows.length > 0 && <p className="text-sm text-muted-foreground">{B.totals(t.count, t.granted, t.grantedCount, t.pending, t.pendingCount)}{t.capped ? B.totalsCapped : ''}</p>}
      <PromoTable rows={rows} batch={batch} empty={list.noOrg ? B.noOrg : B.none} />
    </>
  )
}

export async function PromoView({ db, action, filters, batch }: PromoViewProps) {
  const now = new Date()
  const period = currentPeriod(now)
  const filter = promoListFilter(filters, now)
  const [list, waiting, monthSheets, partners, topups] = await Promise.all([
    promoSheetList(db, filter), pendingPromoCount(db, now), promoMonthSheets(db, period), promoPartners(db), promoTopups(db),
  ])
  const who = await peopleOn(db, [
    ...list.rows.flatMap((s) => [s.recipient_user_id, ...s.detail.per.map((c) => c.customer)]),
    ...topups.map((t) => t.created_by),
  ])
  return (
    <div className="grid min-w-0 gap-8">
      <Section title={P.title}>
        <p className="text-sm text-muted-foreground">{P.intro}</p>
        {waiting > 0 && (
          <p role="status" className="rounded-md border border-primary/40 bg-primary/5 p-3 text-sm font-medium">
            {P.pendingNotice(waiting)}{' '}
            <Link className="text-primary underline-offset-4 hover:underline" href={href({ tab: 'promo', month: 'all', sheet: 'pending' }, promoPath)}>{B.pendingLink}</Link>
          </p>
        )}
        <MutationForm action={action} operation="promoRun" label={P.runNow}>
          <p className="text-sm text-muted-foreground">{P.runHint}</p>
        </MutationForm>
      </Section>
      <Section title={P.sheets}>
        <PromoFilters filter={filter} now={now} />
        <Sheets list={list} rows={list.rows.map((s) => toRow(s, topups, action, now, who))} batch={batch} />
        <PromoPager filter={filter} pages={list.pages} />
      </Section>
      <PromoTopups partners={partners} sheets={monthSheets} topups={topups} period={period} action={action} who={who} />
      <Partners partners={partners} action={action} />
    </div>
  )
}
