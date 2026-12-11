'use client'

import { useState } from 'react'

import type { AdminBadgeRow } from '@/core/footer-badges'
import { Button } from '@/core/ui/button'

import { useAdminAction } from '../shell/use-admin-action'
import type { ActionValue } from '../templates/types'
import { BadgeFormDialog } from './badge-form-dialog'
import { BadgesTable } from './badges-table'
import { FOOTER_BADGES_COPY as COPY } from './copy'
import { emptyForm, toForm, toSaveInput, type BadgeForm } from './form-state'
import { RemoveDialog } from './remove-dialog'

export type FooterBadgeAdminActions = {
  save: (input: unknown) => Promise<ActionValue<string>>
  remove: (input: { id: string }) => Promise<ActionValue<null>>
}

// The suggested ceiling for site-wide footer links (需求单 #02).
const SUGGESTED_MAX = 10

// /admin/footer-badges (ARCHITECTURE §10「页脚徽章」): list, add / edit, delete.
export function FooterBadgesEditor({ rows, actions }: { rows: AdminBadgeRow[]; actions: FooterBadgeAdminActions }) {
  const [editing, setEditing] = useState<{ row: AdminBadgeRow | null } | null>(null)
  const [removing, setRemoving] = useState<AdminBadgeRow | null>(null)
  const { pending, error, notice, run, clearError } = useAdminAction()
  const enabled = rows.filter((row) => row.is_enabled).length

  const save = (form: BadgeForm) =>
    run(
      () => actions.save(toSaveInput(form, editing?.row?.id)),
      () => {
        setEditing(null)
        return COPY.saved
      },
    )
  const remove = (row: AdminBadgeRow) =>
    run(
      () => actions.remove({ id: row.id }),
      () => {
        setRemoving(null)
        return COPY.removed
      },
    )

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">{COPY.intro}</p>
        <Button className="ml-auto" onClick={() => (clearError(), setEditing({ row: null }))}>
          {COPY.add}
        </Button>
      </div>
      {enabled > SUGGESTED_MAX ? <p className="text-sm text-destructive">{COPY.tooMany(enabled)}</p> : null}
      {notice ? <p className="text-sm text-success">{notice}</p> : null}
      {error && !editing ? <p className="text-sm text-destructive">{error}</p> : null}
      <BadgesTable rows={rows} pending={pending} onEdit={(row) => (clearError(), setEditing({ row }))} onRemove={(row) => (clearError(), setRemoving(row))} />
      {editing ? (
        <BadgeFormDialog
          isNew={editing.row === null}
          initial={editing.row ? toForm(editing.row) : emptyForm(rows)}
          pending={pending}
          error={error}
          onCancel={() => setEditing(null)}
          onSave={save}
        />
      ) : null}
      <RemoveDialog target={removing} pending={pending} onCancel={() => setRemoving(null)} onConfirm={remove} />
    </div>
  )
}
