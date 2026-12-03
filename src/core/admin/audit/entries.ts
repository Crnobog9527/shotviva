import { actionDef, KIND_LABELS } from './catalog'
import type { LabelNeeds, Labels } from './labels'
import { isUuid, objectRef, type ObjectRef } from './objects'
import { parseReason, UUID, uuidsIn } from './reason'
import { auditStory } from './sentence'
import type { AuditEntry, AuditObject } from './types'

// Raw admin_audit_log rows + one page's labels → what the list shows. Pure, so the "never a raw
// id on screen" rule is tested here.

export type AuditRow = { id: number; action: string; user_id: string; target_id: string | null; reason: string; created_at: string }

const UNKNOWN_ACCOUNT = '已删除的账号'

function rowRef(row: AuditRow): ObjectRef | null {
  return objectRef({ ...row, json: parseReason(row.reason).json })
}

function actorId(row: AuditRow): string | null {
  return actionDef(row.action).userIs === 'actor' ? row.user_id : auditStory(row.action, row.reason, row.target_id).actorId
}

/** Every id the page needs a label for, gathered so each kind is one read. */
export function labelNeeds(rows: readonly AuditRow[]): LabelNeeds {
  const needs: LabelNeeds = { users: [], orgs: [], templates: [], series: [], seriesSlugs: [] }
  const bucket = { user: needs.users, org: needs.orgs, template: needs.templates, series: needs.series, seriesSlug: needs.seriesSlugs }
  for (const row of rows) {
    const actor = actorId(row)
    if (actor) needs.users.push(actor)
    needs.users.push(...uuidsIn(row.reason))
    const ref = rowRef(row)
    if (ref && ref.type !== 'fixed') bucket[ref.type].push(ref.id)
  }
  // Ids that are not uuids (template ids, slugs) are only looked up in their own tables.
  needs.users = [...new Set(needs.users)].filter(isUuid)
  needs.orgs = [...new Set(needs.orgs)]
  return needs
}

// Ids inside free text (rebinds, owners, members) become the account's email or phone.
function withLabels(text: string, labels: Labels): string {
  return text.replace(UUID, (id) => labels.users.get(id.toLowerCase()) ?? labels.orgs.get(id.toLowerCase()) ?? UNKNOWN_ACCOUNT)
}

type Linked = Exclude<ObjectRef, { type: 'fixed' }>['type']

const LINKED: Record<Exclude<Linked, 'user'>, (id: string, labels: Labels) => AuditObject> = {
  org: (id, l) => ({ type: 'link', label: l.orgs.get(id) ?? '已删除的企业', href: `/admin/orgs/${id}` }),
  template: (id, l) => ({ type: 'link', label: l.templates.get(id) ?? `模板 ${id}`, href: `/admin/templates?edit=${encodeURIComponent(id)}` }),
  series: (id, l) => ({ type: 'link', label: l.series.get(id) ?? '系列', href: `/admin/templates/series?id=${id}` }),
  seriesSlug: (id, l) => ({ type: 'link', label: l.series.get(id) ?? '系列', href: '/admin/templates/series' }),
}

function toObject(ref: ObjectRef | null, labels: Labels): AuditObject | null {
  if (!ref) return null
  if (ref.type === 'fixed') return { type: 'link', label: withLabels(ref.label, labels), href: ref.href }
  if (ref.type === 'user') return { type: 'user', id: ref.id, label: labels.users.get(ref.id) ?? UNKNOWN_ACCOUNT }
  return LINKED[ref.type](ref.id, labels)
}

export function toEntry(row: AuditRow, labels: Labels): AuditEntry {
  const story = auditStory(row.action, row.reason, row.target_id)
  const actor = actorId(row)
  return {
    id: row.id,
    at: row.created_at,
    action: row.action,
    kindLabel: KIND_LABELS[actionDef(row.action).kind],
    sentence: withLabels(story.sentence, labels),
    note: story.note ? withLabels(story.note, labels) : null,
    changes: story.changes.map((change) => ({
      field: change.field,
      before: change.before === null ? null : withLabels(change.before, labels),
      after: withLabels(change.after, labels),
    })),
    actor: actor ? { id: actor, label: labels.users.get(actor) ?? UNKNOWN_ACCOUNT } : null,
    object: toObject(rowRef(row), labels),
  }
}
