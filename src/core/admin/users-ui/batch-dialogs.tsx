'use client'

import { useState, type ReactNode } from 'react'

import { Button } from '@/core/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'
import { Textarea } from '@/core/ui/textarea'

import type { BatchOutcome, UserListRow } from '../users/list-types'
import { AdjustFields } from './adjust-fields'
import { adjustSummary, parseAmount, type AdjustDraft } from './adjust-summary'
import { BatchPeople } from './batch-people'
import { USERS_COPY } from './copy'

const COPY = USERS_COPY.batch

type Person = Pick<UserListRow, 'id' | 'email' | 'phone' | 'credits' | 'freeCredits'>

// Users the batch was refused for (all or nothing: nobody changed).
export type Rejection = { reason: Extract<BatchOutcome, { kind: 'rejected' }>['reason']; people: Person[] }

type Shared = { people: Person[]; pending: boolean; error: string | null; rejection: Rejection | null; onCancel: () => void }

export type BatchAdjustInput = { pool: 'free' | 'paid'; amount: number; reason: string; batchKey: string }

function Frame({ title, body, shared, children, confirm }: { title: string; body: string; shared: Shared; children?: ReactNode; confirm: ReactNode }) {
  return (
    <Dialog open onOpenChange={(open) => !open && shared.onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <BatchPeople people={shared.people} />
        {children}
        {shared.rejection ? (
          <div role="alert" className="grid gap-2">
            <p className="text-sm text-destructive">{COPY.rejected[shared.rejection.reason]}</p>
            <BatchPeople people={shared.rejection.people} label={COPY.who} />
          </div>
        ) : null}
        {shared.error ? (
          <p role="alert" className="text-sm text-destructive">
            {shared.error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={shared.onCancel} disabled={shared.pending}>
            {USERS_COPY.actions.cancel}
          </Button>
          {confirm}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// One batch key per opened dialog: a double click, or a retry after a lost response, is still
// one adjustment per user (admin_batch_adjust_credits, 0621). Same fields and summary line as the
// single-user dialog; no pool is pre-selected.
export function BatchAdjustDialog({ shared, onConfirm }: { shared: Shared; onConfirm: (input: BatchAdjustInput) => void }) {
  const [batchKey] = useState(() => crypto.randomUUID())
  const [draft, setDraft] = useState<AdjustDraft>({ pool: null, amount: '', reason: '' })
  const balances = shared.people.map((person) => ({ free: person.freeCredits, paid: person.credits }))
  const ready = adjustSummary(draft, balances).ready
  const amount = parseAmount(draft.amount)
  const n = shared.people.length
  const submit = () => {
    if (ready && draft.pool && amount !== null) onConfirm({ pool: draft.pool, amount, reason: draft.reason.trim(), batchKey })
  }
  const confirm = (
    <Button disabled={shared.pending || !ready} onClick={submit}>
      {ready && draft.pool && amount !== null ? COPY.adjustConfirm(n, amount, USERS_COPY.pools[draft.pool]) : COPY.adjust}
    </Button>
  )
  return (
    <Frame title={COPY.adjustTitle(n)} body={COPY.adjustBody} shared={shared} confirm={confirm}>
      <AdjustFields draft={draft} onChange={setDraft} balances={balances} />
    </Frame>
  )
}

export function BatchBanDialog({ banned, shared, onConfirm }: { banned: boolean; shared: Shared; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  const n = shared.people.length
  const confirm = (
    <Button variant={banned ? 'destructive' : 'default'} disabled={shared.pending || reason.trim().length === 0} onClick={() => onConfirm(reason.trim())}>
      {banned ? COPY.banConfirm(n) : COPY.unbanConfirm(n)}
    </Button>
  )
  return (
    <Frame title={banned ? COPY.banTitle(n) : COPY.unbanTitle(n)} body={banned ? COPY.banBody : COPY.unbanBody} shared={shared} confirm={confirm}>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">{USERS_COPY.actions.reason}</span>
        <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
    </Frame>
  )
}
