'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { Pencil } from 'lucide-react'

import { Badge } from '@/core/ui/badge'
import { Button } from '@/core/ui/button'
import { cn } from '@/core/ui/cn'
import { Input } from '@/core/ui/input'

import { useAdminAction } from '../shell/use-admin-action'
import type { ActionValue } from '../templates/types'
import type { AdminUserIdentity, UserIdentity } from '../user-identity/types'
import { USERS_COPY } from './copy'
import { ReferrerTag } from './referrer'

const COPY = USERS_COPY.identity

export type SaveLabel = (input: { userId: string; label: string | null }) => Promise<ActionValue<string | null>>

// The note's save action, given once by the admin layout, so every screen that shows a person (the
// user list, the order tables, the user dialog) edits the same note the same way. Without it the
// note is read-only.
export const LabelSaver = createContext<SaveLabel | null>(null)

export function LabelSaverProvider({ save, children }: { save: SaveLabel; children: ReactNode }) {
  return <LabelSaver.Provider value={save}>{children}</LabelSaver.Provider>
}

// Who the account is (Owner 2026-11-23, every screen since 2026-12-08): the referrer, the admin's
// note with an inline editor, the org seat and affiliate status, and the affiliate admin's note.
// The note is the same value the affiliate admin shows for an affiliate (affiliates.admin_label).
export function IdentityLines({ user }: { user: AdminUserIdentity }) {
  const identity = user.identity
  if (!identity) return user.referrer ? <ReferrerTag referrer={user.referrer} /> : null
  return (
    <div className="grid min-w-0 gap-1">
      <ReferrerTag referrer={user.referrer} />
      <LabelLine userId={user.id} label={identity.label} />
      <Seats identity={identity} />
      <AffiliateNote identity={identity} className="line-clamp-2" />
    </div>
  )
}

// The email typed on Waffo's payment page (Owner 2026-12-08), marked as unverified and kept apart
// from the account's own; nothing when it is the same address.
export function ContactEmailLine({ user }: { user: AdminUserIdentity }) {
  const email = user.contactEmail
  if (!email || email.toLowerCase() === user.email?.toLowerCase()) return null
  return (
    <p className="min-w-0 text-xs break-all text-muted-foreground">
      {COPY.contactEmail}：<span className="text-foreground select-all">{email}</span>（{COPY.unverified}）
    </p>
  )
}

// The referrer and the seats alone, without the note: the dialog header, where the note has its
// own block below.
export function IdentityTags({ user }: { user: AdminUserIdentity }) {
  if (!user.referrer && !user.identity?.org && !user.identity?.affiliate) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <ReferrerTag referrer={user.referrer} />
      {user.identity ? <Seats identity={user.identity} /> : null}
    </div>
  )
}

export function AffiliateNote({ identity, className }: { identity: UserIdentity; className?: string }) {
  if (!identity.affiliate?.note) return null
  return (
    <p className={cn('text-xs break-words text-muted-foreground', className)} title={identity.affiliate.note}>
      {COPY.affiliateNote}：{identity.affiliate.note}
    </p>
  )
}

function Seats({ identity }: { identity: UserIdentity }) {
  const { org, affiliate } = identity
  if (!org && !affiliate) return null
  return (
    <div className="flex min-w-0 flex-wrap gap-1">
      {org ? (
        <a href={`/admin/orgs/${encodeURIComponent(org.id)}`} className="max-w-full min-w-0" title={COPY.openOrg}>
          <Badge variant={org.role === 'owner' ? 'default' : 'secondary'} className="max-w-full truncate hover:underline">
            {(org.role === 'owner' ? COPY.owner : COPY.member)(org.name ?? COPY.unknownOrg)}
          </Badge>
        </a>
      ) : null}
      {affiliate ? <Badge variant="outline">{COPY.affiliate(affiliate.status)}</Badge> : null}
    </div>
  )
}

function NoteText({ label, empty }: { label: string | null; empty?: string }) {
  if (label) return <span className="truncate text-sm font-semibold" title={label}>{label}</span>
  return empty ? <span className="text-sm text-muted-foreground">{empty}</span> : null
}

// The note and its pencil; a press turns it into a field. `empty` is shown when there is no note
// (the dialog's block says so in words; table cells stay quiet).
export function LabelLine({ userId, label, empty }: { userId: string; label: string | null; empty?: string }) {
  const save = useContext(LabelSaver)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(label ?? '')
  const { pending, error, run } = useAdminAction()
  if (!save) return <NoteText label={label} empty={empty} />
  if (!editing) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <NoteText label={label} empty={empty} />
        <button
          type="button"
          onClick={() => { setDraft(label ?? ''); setEditing(true) }}
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded px-1 text-xs text-muted-foreground hover:text-foreground"
          aria-label={label ? COPY.editLabel : COPY.addLabel}
        >
          <Pencil aria-hidden className="size-3.5" />
          {label ? null : COPY.addLabel}
        </button>
      </div>
    )
  }
  return (
    <form
      className="grid gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        run(() => save({ userId, label: draft.trim() || null }), () => setEditing(false))
      }}
    >
      <Input value={draft} maxLength={60} autoFocus placeholder={COPY.labelPlaceholder} onChange={(e) => setDraft(e.target.value)} className="h-8 text-sm" aria-label={COPY.editLabel} />
      <div className="flex gap-1">
        <Button type="submit" size="sm" disabled={pending}>{COPY.save}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(false)}>{COPY.cancel}</Button>
      </div>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </form>
  )
}
