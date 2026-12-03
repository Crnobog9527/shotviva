'use client'

import { ConfirmDialog } from '../ui/confirm-dialog'
import { CREDITS_COPY as COPY } from '../orgs/credits-copy'
import { grantPreview, type GrantKind } from '../orgs/grant-preview'
import { num } from './format'

export type GrantDraftFields = { kind: GrantKind; packageId: string; credits: string; cny: string; reference: string; packageName: string | null }

type Props = {
  orgName: string
  pool: number
  draft: GrantDraftFields
  packageCredits: number | null
  pending: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (note: string) => void
}

function notesOf(draft: GrantDraftFields): string[] {
  return [
    draft.packageName ? COPY.notePackage(draft.packageName) : null,
    draft.cny.trim() ? COPY.noteCny(draft.cny.trim()) : null,
    draft.reference.trim() ? COPY.noteReference(draft.reference.trim()) : null,
  ].filter((line): line is string => line !== null)
}

function blockedOf(preview: ReturnType<typeof grantPreview>): string | null {
  if (preview.ok) return null
  return preview.why === 'negative' ? COPY.poolNegative(preview.after) : COPY.amountInvalid
}

// The confirm step of 线下到账 / 后台更正 (DESIGN §7.1.4, money level): the paid pool before →
// after, not undoable (a correction reverses it), the reason becomes the ledger note.
export function GrantConfirm({ orgName, pool, draft, packageCredits, pending, error, onCancel, onConfirm }: Props) {
  const adjust = draft.kind === 'admin_adjust'
  const preview = grantPreview({ kind: draft.kind, credits: draft.credits, packageCredits }, pool)
  return (
    <ConfirmDialog
      open
      onCancel={onCancel}
      title={adjust ? COPY.adjustTitle(orgName, preview.delta) : COPY.bankTitle(orgName, preview.delta)}
      impact={[{ label: COPY.poolLabel, before: num(pool), after: num(preview.after) }]}
      notes={notesOf(draft)}
      undo={{ possible: false, how: COPY.undo }}
      reason={{ required: adjust, presets: adjust ? COPY.adjustReasons : COPY.bankReasons }}
      confirmLabel={adjust ? COPY.adjustConfirm(preview.delta) : COPY.bankConfirm(preview.delta)}
      pending={pending}
      blocked={blockedOf(preview)}
      error={error}
      onConfirm={onConfirm}
    />
  )
}
