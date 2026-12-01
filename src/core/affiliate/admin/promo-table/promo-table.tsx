'use client'
import { useState } from 'react'
import { Button } from '@/core/ui/button'
import { Checkbox } from '@/core/ui/checkbox'
import { BATCH_COPY as B } from '../promo-batch-copy'
import { BatchDialog } from './batch-dialog'
import { HEADS, headClass, SheetRow } from './row'
import type { BatchAction, BatchMode, PromoRow } from './types'

// The grant sheet table (ARCHITECTURE §6.5 渠道商推广积分): one row per sheet, a row opens to the
// full sheet and its single-sheet forms, and the selection runs a batch confirm or reject / void.
// Only sheets something can still be done to can be selected; the server checks each again.

function SelectionBar({ rows, onClear, onRun }: { rows: PromoRow[]; onClear: () => void; onRun: (mode: BatchMode) => void }) {
  const total = rows.reduce((sum, r) => sum + r.total, 0)
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm" role="region" aria-label={B.selected(rows.length, total)}>
      <span className="font-medium">{B.selected(rows.length, total)}</span>
      <Button type="button" size="sm" disabled={!rows.some((r) => r.open)} onClick={() => onRun('confirm')}>{B.batchConfirm}</Button>
      <Button type="button" size="sm" variant="destructive" onClick={() => onRun('void')}>{B.batchVoid}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={onClear}>{B.clearSelection}</Button>
    </div>
  )
}

function useSet() {
  const [set, setSet] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string, on: boolean) => setSet((prev) => {
    const next = new Set(prev)
    if (on) next.add(id)
    else next.delete(id)
    return next
  })
  return { set, toggle, replace: (ids: string[]) => setSet(new Set(ids)) }
}

export function PromoTable({ rows, batch, empty }: { rows: PromoRow[]; batch: BatchAction; empty: string }) {
  const selected = useSet()
  const expanded = useSet()
  // The rows are frozen when the dialog opens: the refresh after the batch must not change what it lists.
  const [run, setRun] = useState<{ mode: BatchMode; rows: PromoRow[] } | null>(null)
  const selectable = rows.filter((r) => r.open || r.voidable)
  const chosen = rows.filter((r) => selected.set.has(r.id) && (r.open || r.voidable))
  const all = selectable.length > 0 && chosen.length === selectable.length
  return (
    <div className="grid min-w-0 gap-3">
      {chosen.length > 0 && <SelectionBar rows={chosen} onClear={() => selected.replace([])} onRun={(mode) => setRun({ mode, rows: mode === 'confirm' ? chosen.filter((r) => r.open) : chosen })} />}
      {rows.length === 0 ? <p className="rounded border border-dashed p-4 text-muted-foreground">{empty}</p> : (
      <div className="relative max-w-full min-w-0 overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="p-2">
                <Checkbox checked={all ? true : chosen.length > 0 ? 'indeterminate' : false} disabled={selectable.length === 0}
                  onCheckedChange={() => selected.replace(all ? [] : selectable.map((r) => r.id))} aria-label={B.selectAll} />
              </th>
              {HEADS.map((h) => <th key={h} className={headClass(h)}>{h}</th>)}
              <th className="p-2"><span className="sr-only">{B.details}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <SheetRow key={row.id} row={row} checked={selected.set.has(row.id)} expanded={expanded.set.has(row.id)}
                onCheck={(on) => selected.toggle(row.id, on)} onToggle={() => expanded.toggle(row.id, !expanded.set.has(row.id))} />
            ))}
          </tbody>
        </table>
      </div>
      )}
      <BatchDialog mode={run?.mode ?? null} rows={run?.rows ?? []} batch={batch} onClose={(ran) => { setRun(null); if (ran) selected.replace([]) }} />
    </div>
  )
}
