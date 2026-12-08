'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useFormatter, useTranslations } from 'next-intl'

import { Button } from '@/core/ui/button'
import { Checkbox } from '@/core/ui/checkbox'

import type { ConsoleMember, ConsoleResult, OwnerConsole } from '../console/types'
import type { OwnerActions } from './actions'
import { BulkBar, BulkToolbar } from './bulk-toolbar'
import { Confirm } from './confirm'
import { DefaultsForm } from './defaults-panel'
import { KeptContext, createKept, newRequestId, useKeptState, type Kept } from './kept-state'
import { PAGE_SIZE, useMemberSelection } from './member-selection'
import { FIELD, Panel, Result } from './parts'
import { memberShowsCustomers, memberShowsPromo, orgShowsPromo } from './promo-visibility'
import { useConsoleAction } from './use-console-action'

const digits = (raw: string) => raw.replace(/\D/g, '').slice(0, 10)

type RowProps = { member: ConsoleMember; actions: OwnerActions; suspended: boolean; label: string }

// The paid monthly allowance (pool_credits, handed out by the owner).
function AllowanceForm({ member, actions, suspended, label }: RowProps) {
  const t = useTranslations('app.org.members')
  const [allowance, setAllowance] = useState(String(member.monthlyAllowance))
  const { pending, outcome, run } = useConsoleAction()
  const value = Number(allowance)
  const valid = allowance !== '' && Number.isInteger(value) && value >= 0
  return (
    <form
      className="grid gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        if (pending || !valid || suspended) return
        run(() => actions.setAllowance({ member: member.userId, allowance: value }), t('allowanceSaved'))
      }}
    >
      <label className="grid gap-1 text-label">
        <span className="font-medium">{t('allowance')}{member.paidFollowsDefault ? <span className="ml-2 text-caption font-normal text-muted-foreground">{t('isDefault')}</span> : null}</span>
        <span className="flex gap-2">
          <input className={FIELD} inputMode="numeric" aria-label={t('allowanceFor', { who: label })} value={allowance} onChange={(e) => setAllowance(digits(e.target.value))} />
          <Button type="submit" size="touch" variant="glass" disabled={pending || !valid || suspended}>{t('save')}</Button>
        </span>
      </label>
      <Result outcome={outcome} />
      {member.paidFollowsDefault ? null : <UseDefault member={member} suspended={suspended}
        reset={(requestId) => actions.bulkSetAllowance({ requestId, members: [member.userId], paid: 'default' })} kind="paid" />}
    </form>
  )
}

// 「恢复默认」: this member's paid allowance or promotion cap follows the org default again.
function UseDefault({ member, kind, suspended, reset }: { member: ConsoleMember; kind: 'paid' | 'limit'; suspended: boolean; reset(requestId: string): Promise<ConsoleResult<object>> }) {
  const t = useTranslations('app.org.members')
  const [requestId, setRequestId] = useKeptState(`${member.userId}:${kind}:default:id`, newRequestId)
  const { pending, outcome, run } = useConsoleAction()
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button type="button" size="touch" variant="ghost" disabled={pending || suspended}
        onClick={() => run(() => reset(requestId), t('defaultRestored'), () => setRequestId(newRequestId()))}>{t('useDefault')}</Button>
      <Result outcome={outcome} />
    </span>
  )
}

// The member's monthly cap on the shared promotion pool (2055–2057): empty = no cap. Every member
// spends from the pool directly; this only limits how much one of them may spend in a month.
function PromoLimitForm({ member, actions, suspended, label }: RowProps) {
  const t = useTranslations('app.org.members')
  const [limit, setLimit] = useState(member.promoLimit === null ? '' : String(member.promoLimit))
  const [requestId, setRequestId] = useKeptState(`${member.userId}:limit:id`, newRequestId)
  const { pending, outcome, run } = useConsoleAction()
  const value = limit === '' ? null : Number(limit)
  const unchanged = value === member.promoLimit && member.promoLimitCustom
  return (
    <form
      className="grid gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        if (pending || suspended || unchanged) return
        run(() => actions.setPromoLimit({ requestId, members: [member.userId], limit: value }), t('limitSaved'), () => setRequestId(newRequestId()))
      }}
    >
      <label className="grid gap-1 text-label">
        <span className="font-medium">{t('promoLimit')}<DefaultMark custom={member.promoLimitCustom} /></span>
        <span className="flex gap-2">
          <input className={FIELD} inputMode="numeric" aria-label={t('promoLimitFor', { who: label })} value={limit} placeholder={t('noLimit')}
            onChange={(e) => { setLimit(digits(e.target.value)); setRequestId(newRequestId()) }} />
          <Button type="submit" size="touch" variant="glass" disabled={pending || suspended || unchanged}>{t('save')}</Button>
        </span>
      </label>
      <PromoUsage member={member} />
      <Result outcome={outcome} />
      {member.promoLimitCustom ? <UseDefault member={member} suspended={suspended} kind="limit"
        reset={(id) => actions.setPromoLimit({ requestId: id, members: [member.userId], limit: 'default' })} /> : null}
    </form>
  )
}

function DefaultMark({ custom }: { custom: boolean }) {
  const t = useTranslations('app.org.members')
  return custom ? null : <span className="ml-2 text-caption font-normal text-muted-foreground">{t('isDefault')}</span>
}

// This month's promotion use against the cap (or the hint when the use could not be read).
function PromoUsage({ member }: { member: ConsoleMember }) {
  const t = useTranslations('app.org.members')
  const format = useFormatter()
  const { promoUsed: used, promoLimit: limit } = member
  return (
    <span className="text-caption text-muted-foreground tabular-nums">
      {used === null ? t('limitHint') : t(limit === null ? 'promoUsedNoLimit' : 'promoUsedOf', {
        used: format.number(used), limit: format.number(limit ?? 0), left: format.number(Math.max(0, (limit ?? 0) - used)),
      })}
    </span>
  )
}

// "Top up manually" (paid): one request id per form, kept until it succeeds, so a double click or a
// retry after a lost answer is the same request to the database.
function GiveForm({ member, actions, suspended, label }: RowProps) {
  const t = useTranslations('app.org.members')
  const router = useRouter()
  const format = useFormatter()
  const [give, setGive] = useKeptState(`${member.userId}:paid:give:amount`, () => '')
  const [requestId, setRequestId] = useKeptState(`${member.userId}:paid:give:id`, newRequestId)
  const { pending, outcome, run } = useConsoleAction()
  const value = Number(give)
  const valid = Number.isInteger(value) && value > 0
  return (
    <form
      className="grid gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        if (pending || !valid || suspended) return
        // The action answers without re-rendering the page; the numbers catch up in the background
        // (after a refused give too: the pool shown may have been stale).
        run(() => actions.allocate({ requestId, member: member.userId, credits: value }), t('given', { count: value }),
          () => { setRequestId(newRequestId()); setGive(''); router.refresh() }, () => router.refresh())
      }}
    >
      <label className="grid gap-1 text-label">
        <span className="font-medium">{t('giveNow')}</span>
        <span className="flex gap-2">
          <input className={FIELD} inputMode="numeric" aria-label={t('giveFor', { who: label })} value={give}
            placeholder={format.number(member.monthlyAllowance)} onChange={(e) => setGive(digits(e.target.value))} />
          <Button type="submit" size="touch" variant="glass" disabled={pending || !valid || suspended}>{pending ? t('giving') : t('give')}</Button>
        </span>
      </label>
      <Result outcome={outcome} />
    </form>
  )
}

function RemoveControl({ member, actions, label, promo }: Omit<RowProps, 'suspended'> & { promo: boolean }) {
  const t = useTranslations('app.org.members')
  const [requestId, setRequestId] = useKeptState(`${member.userId}:remove:id`, newRequestId)
  const [open, setOpen] = useState(false)
  const { pending, outcome, run } = useConsoleAction()
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" size="touch" variant="glass" disabled={pending} onClick={() => setOpen(true)}>{t('remove')}</Button>
      <Result outcome={outcome} />
      <Confirm
        open={open}
        onOpenChange={setOpen}
        title={t('removeTitle', { who: label })}
        description={t(promo ? 'removeBody' : 'removeBodyPaidOnly')}
        confirm={t('removeConfirm')}
        cancel={t('cancel')}
        busy={pending}
        onConfirm={() => run(
          () => actions.removeMember({ requestId, member: member.userId }),
          t('removed'),
          () => { setRequestId(newRequestId()); setOpen(false) },
        )}
      />
    </div>
  )
}

// The paid allowance and "give now", or the promotion cap, for one person, under the pool's name.
function KindForms({ kind, ...props }: RowProps & { kind: 'paid' | 'promo' }) {
  const t = useTranslations('app.org.members')
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-1 text-caption font-medium text-muted-foreground">{t(kind === 'paid' ? 'paidKind' : 'promoKind')}</legend>
      {/* Keyed by the value in force, so 恢复默认 or a new org default refreshes the field. */}
      {kind === 'paid' ? (
        <>
          <AllowanceForm key={`paid:${props.member.monthlyAllowance}:${props.member.paidFollowsDefault}`} {...props} />
          <GiveForm {...props} />
        </>
      ) : <PromoLimitForm key={`limit:${props.member.promoLimit}:${props.member.promoLimitCustom}`} {...props} />}
    </fieldset>
  )
}

// One person: a compact row (account, role, what they hold, customers); tapping it opens the editor
// (allowances, "top up manually", removal) in place.
type MemberRowProps = { member: ConsoleMember; org: OwnerConsole['org']; actions: OwnerActions; pick: { checked: boolean; toggle(): void } | null; open: boolean; onToggle(): void }

// Scroll the list container (the row's parent) just enough to show the whole row.
export function revealInList(row: HTMLElement | null) {
  const list = row?.parentElement
  if (!row || !list) return
  const top = row.offsetTop // the list is positioned, so this is relative to it
  if (top < list.scrollTop) list.scrollTop = top
  else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + row.offsetHeight - list.clientHeight
}

// What the row shows besides paid credits (see promo-visibility.ts).
type Shows = { promo: boolean; customers: boolean }

// 「本月推广已用 120 / 500」, or 「（不限）」 without a cap.
function promoLine(member: ConsoleMember, t: ReturnType<typeof useTranslations>) {
  const used = member.promoUsed ?? 0
  return member.promoLimit === null ? t('promoUsedRowNoLimit', { used }) : t('promoUsedRow', { used, limit: member.promoLimit })
}

function MemberSummary({ member, label, shows }: { member: ConsoleMember; label: string; shows: Shows }) {
  const t = useTranslations('app.org.members')
  return (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 break-all font-medium">{label}</span>
        {member.role === 'owner' ? <span className="shrink-0 rounded-full border border-hairline bg-card px-2 py-0.5 text-caption font-normal">{t('owner')}</span> : null}
      </span>
      <span className="flex flex-wrap gap-x-2 text-caption text-muted-foreground tabular-nums">
        <span className="whitespace-nowrap">{t('held', { count: member.heldCredits })}</span>
        {shows.promo ? <span className="whitespace-nowrap">{promoLine(member, t)}</span> : null}
        {shows.customers ? <span className="whitespace-nowrap">{t('customers', { count: member.customers })}</span> : null}
      </span>
    </>
  )
}

function Chevron({ show, open }: { show: boolean; open: boolean }) {
  return show ? <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} /> : null
}

function MemberEditor({ id, hidden, promo, ...props }: RowProps & { id: string; hidden: boolean; promo: boolean }) {
  return (
    <div id={id} hidden={hidden} className="space-y-3 pb-4 pt-2">
      <KindForms {...props} kind="paid" />
      {promo ? <KindForms {...props} kind="promo" /> : null}
      {props.member.role === 'owner' ? null : <RemoveControl {...props} promo={promo} />}
    </div>
  )
}

function MemberRow({ member, org, actions, pick, open, onToggle }: MemberRowProps) {
  const t = useTranslations('app.org.members')
  const label = member.account ?? t('unknown')
  const suspended = org.status === 'suspended'
  const shows = { promo: memberShowsPromo(org, member), customers: memberShowsCustomers(org, member) }
  const panelId = `member-editor-${member.userId}`
  // Once opened, the editor stays mounted (hidden when closed) so a request id, a typed amount or an
  // answer still on its way survives collapsing the row: a retry is the same request.
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  // An editor the owner opens near the bottom of the scrolling list is brought into view inside the
  // list only (never the page), and only when `open` goes from false to true: a row that mounts open
  // (first load, or back after a filter or page change) does not move anything.
  const rowRef = useRef<HTMLLIElement>(null)
  const wasOpen = useRef(open)
  useEffect(() => {
    if (open && !wasOpen.current) revealInList(rowRef.current)
    wasOpen.current = open
  }, [open])
  return (
    <li ref={rowRef} className={`scroll-my-2 px-3 py-1 ${open ? 'bg-card shadow-[inset_3px_0_0_var(--color-primary)]' : ''}`}>
      <div className="flex items-center gap-3">
        {pick ? <Checkbox checked={pick.checked} onCheckedChange={pick.toggle} aria-label={t('pick', { who: label })} className="size-5 shrink-0" /> : null}
        {pick ? (
          <div className="grid min-h-14 min-w-0 flex-1 content-center gap-0.5"><MemberSummary member={member} label={label} shows={shows} /></div>
        ) : (
          <button type="button" aria-expanded={open} aria-controls={opened ? panelId : undefined} onClick={onToggle}
            className="grid min-h-14 min-w-0 flex-1 content-center gap-0.5 text-left">
            <MemberSummary member={member} label={label} shows={shows} />
          </button>
        )}
        <Chevron show={!pick} open={open} />
      </div>
      {!pick && opened ? <MemberEditor id={panelId} hidden={!open} promo={shows.promo} member={member} actions={actions} suspended={suspended} label={label} /> : null}
    </li>
  )
}

// `initialOpen`: the member whose editor starts open (the rows start collapsed otherwise).
export function MembersPanel({ data, actions, initialOpen = null }: { data: OwnerConsole; actions: OwnerActions; initialOpen?: string | null }) {
  const t = useTranslations('app.org.members')
  const suspended = data.org.status === 'suspended'
  const selection = useMemberSelection(data.members, initialOpen)
  // Request ids and typed amounts outlive the rows (filter, paging and selection mode unmount them).
  const [kept] = useState<Kept>(createKept)
  return (
    <KeptContext.Provider value={kept}>
    <Panel title={t('title')} hint={t(orgShowsPromo(data.org) ? 'hint' : 'hintPaidOnly')}>
      <DefaultsForm data={data} actions={actions} />
      <BulkToolbar selection={selection} disabled={suspended} />
      <section aria-label={t('listTitle', { count: data.memberTotal })} className="overflow-hidden rounded-xl border border-hairline bg-wash">
        <h3 className="border-b border-hairline px-3 py-2 text-label font-medium">{t('listTitle', { count: data.memberTotal })}</h3>
        <ul className="relative max-h-[60vh] divide-y divide-hairline overflow-y-auto overscroll-contain sm:max-h-[28rem]">
          {selection.visible.map((member) => (
            <MemberRow key={member.userId} member={member} org={data.org} actions={actions}
              open={selection.open === member.userId} onToggle={() => selection.toggleOpen(member.userId)}
              pick={selection.selecting ? { checked: selection.selected.includes(member.userId), toggle: () => selection.toggle(member.userId) } : null} />
          ))}
        </ul>
        {selection.shown.length === 0 && data.members.length > 0 ? <p className="px-3 py-3 text-label text-muted-foreground">{t('noMatch')}</p> : null}
        {data.members.length <= 1 ? <p className="border-t border-hairline px-3 py-3 text-label text-muted-foreground">{t('inviteEmpty')}</p> : null}
      </section>
      {selection.hidden > 0 ? (
        <Button type="button" size="touch" variant="glass" onClick={selection.showMore}>
          {t('showMore', { count: Math.min(PAGE_SIZE, selection.hidden), shown: selection.visible.length, total: selection.shown.length })}
        </Button>
      ) : null}
      <BulkBar selection={selection} data={data} actions={actions} />
      {data.memberTotal > data.members.length ? <p className="text-caption text-muted-foreground">{t('truncated', { shown: data.members.length, total: data.memberTotal })}</p> : null}
    </Panel>
    </KeptContext.Provider>
  )
}
