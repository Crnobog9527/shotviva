// admin_audit_log.reason is one text column written three ways (see catalog.ts): the admin's own
// typed reason, a machine string, or a JSON object (jsonb::text) that may carry before/after
// values, the admin's reason or the actor. This turns it into what the list shows.

export type AuditChange = { field: string | null; before: string | null; after: string }

export type ParsedReason = {
  /** The reason as JSON, when it is a JSON object. */
  json: Record<string, unknown> | null
  /** The reason text with any 「· 操作人 <uuid>」 suffix removed (null for JSON). */
  text: string | null
  /** The admin who did it when only the reason names them. */
  actorId: string | null
  /** The admin's own words, when the reason carries them. */
  note: string | null
  changes: AuditChange[]
}

export const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const ACTOR_SUFFIX = /\s*·\s*操作人\s+([0-9a-f-]{36})\s*$/i
// Bookkeeping fields every row diff would list; never what the admin changed.
export const NOISE_FIELDS: ReadonlySet<string> = new Set(['created_at', 'updated_at', 'created_by', 'updated_by', 'expected_updated_at', 'revision', 'terms_version'])
const MAX_CHANGES = 4

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function parseJson(reason: string): Record<string, unknown> | null {
  if (!reason.startsWith('{')) return null
  try {
    const value: unknown = JSON.parse(reason)
    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

/** A value as one short line: strings as they are, everything else as compact JSON. */
export function shortValue(value: unknown): string {
  if (value === null || value === undefined) return '无'
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.length > 60 ? `${text.slice(0, 57)}…` : text
}

// What changed between two values: one line for scalars, the differing fields for objects.
export function diff(field: string | null, before: unknown, after: unknown): AuditChange[] {
  if (isRecord(before) && isRecord(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !NOISE_FIELDS.has(key))
    return keys.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])).map((key) => ({ field: key, before: shortValue(before[key]), after: shortValue(after[key]) }))
  }
  if (JSON.stringify(before) === JSON.stringify(after)) return []
  return [{ field, before: before === undefined || before === null ? null : shortValue(before), after: shortValue(after) }]
}

function jsonChanges(json: Record<string, unknown>): AuditChange[] {
  if ('before' in json || 'after' in json) return diff(null, json.before, json.after)
  if ('from' in json && 'to' in json) return diff(null, json.from, json.to)
  return Object.entries(json).flatMap(([key, value]) => (isRecord(value) && 'after' in value ? diff(key, value.before, value.after) : []))
}

function jsonNote(json: Record<string, unknown>): string | null {
  for (const key of ['reason', 'note']) {
    const value = json[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return null
}

export function parseReason(reason: string): ParsedReason {
  const json = parseJson(reason)
  if (json) {
    const actor = typeof json.actor === 'string' && json.actor.match(UUID)?.[0] === json.actor ? json.actor : null
    return { json, text: null, actorId: actor, note: jsonNote(json), changes: jsonChanges(json).slice(0, MAX_CHANGES) }
  }
  const match = reason.match(ACTOR_SUFFIX)
  return { json: null, text: match ? reason.slice(0, match.index).trim() : reason, actorId: match?.[1] ?? null, note: null, changes: [] }
}

/** Every uuid the reason names (accounts in rebinds, owners, members), for one label read. */
export function uuidsIn(reason: string): string[] {
  return [...new Set((reason.match(UUID) ?? []).map((id) => id.toLowerCase()))]
}
