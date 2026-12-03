import type { AuditChange } from './reason'

// One 操作记录 row as the page shows it: every id already turned into a label and a link.

export type AuditObject =
  | { type: 'user'; id: string; label: string }
  | { type: 'link'; label: string; href: string | null }

/** Who did it: an admin, or 「未记录」 when the writing function keeps no actor. */
export type AuditActor = { id: string; label: string } | null

export type AuditEntry = {
  id: number
  at: string
  action: string
  kindLabel: string
  sentence: string
  note: string | null
  changes: AuditChange[]
  actor: AuditActor
  object: AuditObject | null
}

export type AuditAdmin = { id: string; label: string }

export type AuditPage = { entries: AuditEntry[]; total: number; admins: AuditAdmin[]; objectMissing: boolean }
