import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { AUDIT_PATH, type AuditFilters } from '../audit/filters'
import type { AuditEntry } from '../audit/types'
import { SortHeader } from '../ui/data-list'
import { Actor, ObjectCell, What, When } from './audit-cells'
import { AUDIT_COPY } from './copy'

const COPY = AUDIT_COPY.columns

// A table from md up; cards on phones (DESIGN §7.1 §9), no sideways scrolling.
export function AuditList({ entries, filters }: { entries: readonly AuditEntry[]; filters: AuditFilters }) {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-40">
                <SortHeader path={AUDIT_PATH} query={filters.query} column="time" sort={filters.sort}>
                  {COPY.time}
                </SortHeader>
              </TableHead>
              <TableHead className="w-56">{COPY.actor}</TableHead>
              <TableHead>{COPY.what}</TableHead>
              <TableHead className="w-64">{COPY.object}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((entry) => (
              <TableRow key={entry.id} className="align-top">
                <TableCell><When at={entry.at} /></TableCell>
                <TableCell className="whitespace-normal"><Actor actor={entry.actor} /></TableCell>
                <TableCell className="whitespace-normal"><What entry={entry} /></TableCell>
                <TableCell className="whitespace-normal"><ObjectCell object={entry.object} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="grid gap-3 md:hidden">
        {entries.map((entry) => (
          <li key={entry.id} className="grid gap-2 rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <When at={entry.at} />
              <Actor actor={entry.actor} />
            </div>
            <What entry={entry} />
            <ObjectCell object={entry.object} />
          </li>
        ))}
      </ul>
    </>
  )
}
