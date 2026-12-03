import Link from 'next/link'

import { formatBeijing } from '../shell/format'
import type { AuditActor, AuditEntry, AuditObject } from '../audit/types'
import { UserLink } from '../users-ui/user-link'
import { AUDIT_COPY as COPY, FIELD_LABELS, VALUE_LABELS } from './copy'

const shown = (value: string) => VALUE_LABELS[value] ?? value

// The pieces of one 操作记录 row, shared by the table (md and up) and the phone cards.

export function When({ at }: { at: string }) {
  const time = formatBeijing(at)
  return (
    <time dateTime={at} className="font-mono text-xs whitespace-nowrap tabular-nums text-muted-foreground">
      {time}
    </time>
  )
}

export function Actor({ actor }: { actor: AuditActor }) {
  if (!actor) return <span className="text-sm text-muted-foreground" title={COPY.notRecordedHint}>{COPY.notRecorded}</span>
  return (
    <UserLink userId={actor.id} className="text-sm [overflow-wrap:anywhere]">
      {actor.label}
    </UserLink>
  )
}

export function ObjectCell({ object }: { object: AuditObject | null }) {
  if (!object) return <span className="text-sm text-muted-foreground">—</span>
  if (object.type === 'user') {
    return (
      <UserLink userId={object.id} className="text-sm [overflow-wrap:anywhere]">
        {object.label}
      </UserLink>
    )
  }
  if (!object.href) return <span className="text-sm [overflow-wrap:anywhere]">{object.label}</span>
  return (
    <Link href={object.href} className="text-sm text-primary [overflow-wrap:anywhere] hover:underline">
      {object.label}
    </Link>
  )
}

// What was done: the kind, the sentence, before → after and the admin's own reason.
export function What({ entry }: { entry: AuditEntry }) {
  return (
    <div className="grid min-w-0 gap-1">
      <p className="text-sm">
        <span className="mr-2 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{entry.kindLabel}</span>
        {entry.sentence}
      </p>
      {entry.changes.map((change, index) => (
        <p key={index} className="font-mono text-xs [overflow-wrap:anywhere] text-muted-foreground">
          {change.field ? `${FIELD_LABELS[change.field] ?? change.field}：` : ''}
          {change.before === null ? `${COPY.changedTo} ` : `${shown(change.before)} ${COPY.changeArrow} `}
          <span className="text-foreground">{shown(change.after)}</span>
        </p>
      ))}
      {entry.note ? (
        <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
          {COPY.reason}：{entry.note}
        </p>
      ) : null}
    </div>
  )
}
