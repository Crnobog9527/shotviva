'use client'

import { useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'

import { Button } from '@/core/ui/button'

import type { ConsoleResult, OwnerConsole } from '../console/types'
import type { OwnerActions } from './actions'
import { Confirm } from './confirm'
import { FIELD, Result } from './parts'
import { orgShowsPromo } from './promo-visibility'
import { useConsoleAction } from './use-console-action'

const digits = (raw: string) => raw.replace(/\D/g, '').slice(0, 10)

// What a new default touches, for the confirm: members who follow it, and (paid) how many of
// those had 0 / nothing set (they start receiving it).
export function defaultsImpact(data: OwnerConsole, change: { paid?: number; limit?: number | null }) {
  const members = data.members
  const paidFollowers = members.filter((m) => m.paidFollowsDefault)
  return {
    paid: change.paid === undefined ? null : { followers: paidFollowers.length, unset: paidFollowers.filter((m) => m.paidUnset).length },
    limit: change.limit === undefined ? null : { followers: members.filter((m) => !m.promoLimitCustom).length },
  }
}

// Only the values that differ from what is saved; an empty cap field is "no cap" (null).
function changedDefaults(data: OwnerConsole, paid: string, limit: string): { paid?: number; limit?: number | null } {
  const cap = limit === '' ? null : Number(limit)
  return {
    ...(paid !== '' && Number(paid) !== data.org.defaultPaidAllowance ? { paid: Number(paid) } : {}),
    ...(cap !== data.org.defaultPromoLimit ? { limit: cap } : {}),
  }
}

function confirmLines(data: OwnerConsole, change: { paid?: number; limit?: number | null }, t: ReturnType<typeof useTranslations>, format: ReturnType<typeof useFormatter>) {
  const impact = defaultsImpact(data, change)
  return [
    impact.paid ? t('confirmPaid', { followers: impact.paid.followers, unset: impact.paid.unset, value: format.number(change.paid ?? 0) }) : null,
    impact.limit ? (change.limit === null || change.limit === undefined
      ? t('confirmNoLimit', { followers: impact.limit.followers })
      : t('confirmLimit', { followers: impact.limit.followers, value: format.number(change.limit) })) : null,
    t('confirmPin'),
  ].filter(Boolean).join(' ')
}

// 「默认设置」 (ARCHITECTURE §6.5): the paid monthly allowance and the monthly promotion cap of every
// member without a personal setting, people who join later included. Only what changed is sent,
// after a confirm that says whom it reaches. The promotion pool itself is shared: nothing is handed
// out, the cap only limits what one member may spend of it in a month (empty = no cap).
export function DefaultsForm({ data, actions }: { data: OwnerConsole; actions: OwnerActions }) {
  const t = useTranslations('app.org.defaults')
  const format = useFormatter()
  const [paid, setPaidValue] = useState(String(data.org.defaultPaidAllowance))
  const [limit, setLimitValue] = useState(data.org.defaultPromoLimit === null ? '' : String(data.org.defaultPromoLimit))
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [confirming, setConfirming] = useState(false)
  const { pending, outcome, run } = useConsoleAction()
  // Changed values are a new request (a repeat of the same one stays idempotent).
  const setPaid = (next: string) => { setPaidValue(next); setRequestId(crypto.randomUUID()) }
  const setLimit = (next: string) => { setLimitValue(next); setRequestId(crypto.randomUUID()) }
  const change = changedDefaults(data, paid, limit)
  const changed = change.paid !== undefined || change.limit !== undefined
  const suspended = data.org.status === 'suspended'
  const lines = confirmLines(data, change, t, format)
  // Without promotion credits the cap is not shown, so it is never changed or sent.
  const promoShown = orgShowsPromo(data.org)
  // The two values are two saves with their own request ids (namespaced per kind on the server);
  // a retry after a partial failure repeats the first harmlessly.
  const save = async (): Promise<ConsoleResult<object>> => {
    if (change.paid !== undefined) {
      const saved = await actions.setDefaults({ requestId, paid: change.paid })
      if (!saved.ok) return saved
    }
    return change.limit !== undefined ? actions.setDefaultPromoLimit({ requestId, limit: change.limit }) : { ok: true }
  }
  return (
    <form
      className="grid gap-2 rounded-md border border-hairline p-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (pending || !changed || suspended) return
        setConfirming(true)
      }}
    >
      <p className="font-medium">{t('title')}</p>
      <p className="text-caption text-muted-foreground">{t(promoShown ? 'hint' : 'hintPaidOnly')}</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-label"><span>{t('paid')}</span><input className={FIELD} inputMode="numeric" value={paid} onChange={(e) => setPaid(digits(e.target.value))} /></label>
        {promoShown ? <label className="grid gap-1 text-label"><span>{t('limit')}</span><input className={FIELD} inputMode="numeric" value={limit} placeholder={t('noLimit')} onChange={(e) => setLimit(digits(e.target.value))} /></label> : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="touch" variant="glass" disabled={pending || !changed || suspended}>{t('save')}</Button>
        <Result outcome={outcome} />
      </div>
      <Confirm open={confirming} onOpenChange={setConfirming} title={t('confirmTitle')} description={lines} confirm={t('save')} cancel={t('cancel')} busy={pending}
        onConfirm={() => run(save, t('saved'), () => { setRequestId(crypto.randomUUID()); setConfirming(false) })} />
    </form>
  )
}
