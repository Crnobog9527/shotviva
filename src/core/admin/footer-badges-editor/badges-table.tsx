'use client'

import type { AdminBadgeRow } from '@/core/footer-badges'
import { Badge } from '@/core/ui/badge'
import { Button } from '@/core/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/core/ui/table'

import { FOOTER_BADGES_COPY as COPY } from './copy'

type Props = {
  rows: AdminBadgeRow[]
  pending: boolean
  onEdit: (row: AdminBadgeRow) => void
  onRemove: (row: AdminBadgeRow) => void
}

const COLUMNS = ['order', 'name', 'link', 'image', 'status'] as const

export function BadgesTable({ rows, pending, onEdit, onRemove }: Props) {
  if (rows.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">{COPY.empty}</p>
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {COLUMNS.map((column) => (
            <TableHead key={column}>{COPY.columns[column]}</TableHead>
          ))}
          <TableHead className="text-right">{COPY.columns.actions}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="font-mono text-xs">{row.sort_order}</TableCell>
            <TableCell>{row.name}</TableCell>
            <TableCell className="max-w-72">
              <div className="truncate font-mono text-xs">{row.link_url}</div>
              {row.rel ? <div className="text-xs text-muted-foreground">rel=&quot;{row.rel}&quot;</div> : null}
            </TableCell>
            <TableCell>
              {row.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- the directory's own image, as the footer shows it
                <img src={row.image_url} alt={row.alt_text} width={row.image_width ?? undefined} height={row.image_height ?? undefined} className="h-8 w-auto" />
              ) : (
                <span className="text-xs text-muted-foreground">{COPY.textLink}</span>
              )}
            </TableCell>
            <TableCell>
              <Badge variant={row.is_enabled ? 'default' : 'secondary'}>{row.is_enabled ? COPY.status.on : COPY.status.off}</Badge>
            </TableCell>
            <TableCell>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" disabled={pending} onClick={() => onEdit(row)}>
                  {COPY.edit}
                </Button>
                <Button variant="outline" size="sm" disabled={pending} onClick={() => onRemove(row)}>
                  {COPY.remove}
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
