import { actionsOfKind, actorActions, subjectActions, type AuditKind } from './catalog'

// The PostgREST filter for 操作人 and 对象 (DESIGN §7.1 §6). Pure strings, so they are tested
// without a database. Values are only uuids and plain ids (checked by the callers), never
// free text, so nothing needs quoting.

// Rows whose user_id is the user acted on but whose reason names the admin (操作人 <uuid>, or
// "actor" in a JSON reason): clawbacks, payment acknowledgements, dispute submits, Waffo renewals.
export const ACTOR_IN_REASON = ['clawback_payment', 'payment_acknowledge', 'payment_unacknowledge', 'submit_dispute', 'waffo_renewal_settled', 'waffo_renewal_refunded'] as const

const list = (values: readonly string[]) => `(${values.join(',')})`

/** Rows this admin did: as user_id on actor actions, or named in the reason of the others. */
export function actorClause(actor: string): string {
  return `or(and(user_id.eq.${actor},action.in.${list(actorActions())}),and(action.in.${list(ACTOR_IN_REASON)},reason.ilike.*${actor}*))`
}

/** Rows about these objects: their target, or the user acted on for subject actions. */
export function objectClause(targets: readonly string[], users: readonly string[]): string | null {
  const parts: string[] = []
  if (targets.length > 0) parts.push(`target_id.in.${list(targets)}`)
  if (users.length > 0) parts.push(`and(user_id.in.${list(users)},action.in.${list(subjectActions())})`)
  return parts.length > 0 ? `or(${parts.join(',')})` : null
}

/** One `or` filter value from the clauses above (each an `or(...)`), or null for none. */
export function combineClauses(clauses: readonly string[]): string | null {
  if (clauses.length === 0) return null
  if (clauses.length === 1) return clauses[0]!.slice(3, -1)
  return `and(${clauses.join(',')})`
}

export function kindActions(kind: AuditKind | undefined): string[] | null {
  return kind ? actionsOfKind(kind) : null
}

// What the 对象 box may match as a target id directly: template ids, series slugs, product ids,
// Stripe ids, payment numbers. Anything else is only looked up as a person or an org.
export const PLAIN_ID = /^[\w.:-]{1,120}$/
