'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'
import { cn } from '@/core/ui/cn'
import { ResponsiveSheet } from '@/core/ui/responsive-sheet'
import { Textarea } from '@/core/ui/textarea'

import { canConfirm, cleanReason, pickReason, REASON_MAX } from './confirm'
import { CONFIRM_COPY as COPY } from './copy'

/** One number the action changes, shown as before → after. */
export type ConfirmImpact = { label: string; before: string; after: string }

export type ConfirmDialogProps = {
  open: boolean
  onCancel: () => void
  /** What is done and to whom: 「给 海岸餐饮集团 的付费积分池加 5,000 积分」. */
  title: string
  impact: readonly ConfirmImpact[]
  /** Further effects or context, one line each. */
  notes?: readonly string[]
  /** Whether it can be undone, and how (or what to do instead). Irreversible makes the button red. */
  undo: { possible: boolean; how: string }
  /** Left out when the action has nowhere to keep a reason (the dialog then asks for none). */
  reason?: { required: boolean; presets: readonly string[] }
  /** The button names the action and the number: 「加 5,000 积分」, never 「确定」. */
  confirmLabel: string
  pending: boolean
  /** Why the action cannot go ahead as it stands (a balance would go below zero). */
  blocked?: string | null
  /** The last failure, shown in the dialog so it stays open for a retry. */
  error?: string | null
  onConfirm: (reason: string) => void
}

// The admin's one confirm dialog for dangerous actions (DESIGN §7.1.4): title, impact (before →
// after), whether it can be undone, a reason with common picks, and a button that states the
// action. A centred dialog on desktop, a bottom sheet with a full-width button on phones. Mount it
// only while open so each opening starts with an empty reason.
export function ConfirmDialog({ open, onCancel, title, impact, notes = [], undo, reason, confirmLabel, pending, blocked = null, error = null, onConfirm }: ConfirmDialogProps) {
  const [text, setText] = useState('')
  const ready = canConfirm({ reason: text, required: reason?.required ?? false, pending, blocked: blocked !== null })
  return (
    <ResponsiveSheet open={open} onOpenChange={(next) => !next && !pending && onCancel()} title={title} description={COPY.impact}>
      <div className="mt-3 grid gap-4 text-sm">
        <ImpactList impact={impact} notes={notes} blocked={blocked} />
        <UndoLine undo={undo} />
        {reason ? <ReasonField value={text} onChange={setText} required={reason.required} presets={reason.presets} /> : null}
        {error ? <p role="alert" className="text-destructive">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" className="min-h-11 w-full sm:w-auto" disabled={pending} onClick={onCancel}>{COPY.cancel}</Button>
          <Button variant={undo.possible ? 'default' : 'destructive'} className="min-h-11 w-full sm:w-auto" disabled={!ready} onClick={() => onConfirm(cleanReason(text))}>
            <ButtonLabel pending={pending} label={confirmLabel} />
          </Button>
        </div>
      </div>
    </ResponsiveSheet>
  )
}

function UndoLine({ undo }: { undo: ConfirmDialogProps['undo'] }) {
  return (
    <p className={cn('rounded-md px-3 py-2', undo.possible ? 'bg-foreground/5' : 'bg-destructive/10 text-destructive')}>
      <span className="font-medium">{undo.possible ? COPY.undoYes : COPY.undoNo}</span>
      {'：'}{undo.how}
    </p>
  )
}

function ButtonLabel({ pending, label }: { pending: boolean; label: string }) {
  return <>{pending ? COPY.working : label}</>
}

function ImpactList({ impact, notes, blocked }: { impact: readonly ConfirmImpact[]; notes: readonly string[]; blocked: string | null }) {
  return (
    <div className="grid gap-2">
      {impact.map((row) => (
        <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-md border border-border px-3 py-2">
          <span className="text-muted-foreground">{row.label}</span>
          <span className="font-mono tabular-nums">
            {row.before} <span aria-hidden="true">→</span><span className="sr-only">变为</span> <span className="font-semibold">{row.after}</span>
          </span>
        </div>
      ))}
      {notes.map((line) => <p key={line} className="text-muted-foreground [overflow-wrap:anywhere]">{line}</p>)}
      {blocked ? <p role="alert" className="text-destructive">{blocked}</p> : null}
    </div>
  )
}

function ReasonField({ value, onChange, required, presets }: { value: string; onChange: (v: string) => void; required: boolean; presets: readonly string[] }) {
  return (
    <div className="grid gap-2">
      <label className="grid gap-1">
        <span className="font-medium">{required ? COPY.reason : COPY.reasonOptional}</span>
        <Textarea rows={2} maxLength={REASON_MAX} required={required} value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      {presets.length > 0 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label={COPY.presets}>
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={value.trim() === preset}
              onClick={() => onChange(pickReason(value, preset))}
              className="inline-flex min-h-11 items-center rounded-full border border-border px-3 text-xs aria-pressed:border-primary aria-pressed:text-primary sm:min-h-8"
            >
              {preset}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
