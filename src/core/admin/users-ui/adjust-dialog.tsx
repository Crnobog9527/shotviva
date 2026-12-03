'use client'

import { useLayoutEffect, useState } from 'react'

import { Button } from '@/core/ui/button'
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'

import { AdjustFields } from './adjust-fields'
import { adjustSummary, parseAmount, type AdjustDraft, type PoolBalances } from './adjust-summary'
import { USERS_COPY } from './copy'

const COPY = USERS_COPY.actions

export type AdjustInput = { pool: 'free' | 'paid'; amount: number; reason: string; idempotencyKey: string }

export type { PoolBalances }

type Props = {
  balances: PoolBalances
  pending: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (input: AdjustInput) => void
}

// One idempotency key per opened dialog: a double click is still one adjustment. The summary line
// shows the pool after the change (borrowed from Graylum's admin) so a typo is caught here; the
// admin picks the pool, nothing is pre-selected (same fields as the batch dialog).
export function AdjustDialog({ balances, pending, error, onCancel, onConfirm }: Props) {
  const [key] = useState(() => crypto.randomUUID())
  const [draft, setDraft] = useState<AdjustDraft>({ pool: null, amount: '', reason: '' })
  // Radix updates the top dismissable layer in a passive effect. An immediate Escape
  // after reopening must dismiss this form even while the profile still owns that listener.
  useLayoutEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.stopPropagation()
      event.preventDefault()
      onCancel()
    }
    window.addEventListener('keydown', dismiss, true)
    return () => window.removeEventListener('keydown', dismiss, true)
  }, [onCancel])
  const ready = adjustSummary(draft, [balances]).ready
  const amount = parseAmount(draft.amount)
  const confirm = () => {
    if (ready && draft.pool && amount !== null) onConfirm({ pool: draft.pool, amount, reason: draft.reason.trim(), idempotencyKey: key })
  }
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{COPY.adjustTitle}</DialogTitle>
        <DialogDescription>{COPY.adjustBody}</DialogDescription>
      </DialogHeader>
      <AdjustFields draft={draft} onChange={setDraft} balances={[balances]} />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter>
        <Button variant="outline" onClick={onCancel} disabled={pending}>
          {COPY.cancel}
        </Button>
        <Button disabled={pending || !ready} onClick={confirm}>
          {ready && draft.pool && amount !== null ? COPY.adjustConfirm(amount, USERS_COPY.pools[draft.pool]) : COPY.adjust}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
