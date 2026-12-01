'use client'
import { Fragment } from 'react'
import { Badge } from '@/core/ui/badge'
import { Button } from '@/core/ui/button'
import { Checkbox } from '@/core/ui/checkbox'
import { BATCH_COPY as B } from '../promo-batch-copy'
import type { PromoRow } from './types'

export const n = (value: number) => value.toLocaleString('zh-CN')
export const HEADS = [B.colOrg, B.colPeriod, B.colState, B.colBase, B.colBonus, B.colClawback, B.colCarry, B.colTotal, B.colExpires, B.colTime] as const
const NUMERIC = new Set<string>([B.colBase, B.colBonus, B.colClawback, B.colCarry, B.colTotal])

export function headClass(head: string) {
  return NUMERIC.has(head) ? 'p-2 text-right whitespace-nowrap' : 'p-2 whitespace-nowrap'
}

function StateBadge({ state }: { state: string }) {
  const variant = state === 'pending' ? 'default' : state === 'voided' ? 'destructive' : 'outline'
  return <Badge variant={variant}>{B.states[state] ?? state}</Badge>
}

type Props = { row: PromoRow; checked: boolean; expanded: boolean; onCheck: (on: boolean) => void; onToggle: () => void }

export function SheetRow({ row, checked, expanded, onCheck, onToggle }: Props) {
  const num = 'p-2 text-right font-mono tabular-nums whitespace-nowrap'
  return (
    <Fragment>
      <tr className={expanded ? 'border-t bg-muted/40' : 'border-t'}>
        <td className="p-2">
          <Checkbox checked={checked} disabled={!row.open && !row.voidable} onCheckedChange={(v) => onCheck(v === true)} aria-label={B.selectRow(`${row.org} ${row.period}`)} />
        </td>
        <td className="max-w-48 p-2 font-medium [overflow-wrap:anywhere]">{row.org}</td>
        <td className="p-2 font-mono whitespace-nowrap">{row.period}</td>
        <td className="p-2"><StateBadge state={row.state} /></td>
        <td className={num}>{n(row.base)}</td>
        <td className={num}>{n(row.bonus)}</td>
        <td className={num}>{n(row.clawback)}</td>
        <td className={num}>{n(row.carry)}</td>
        <td className={`${num} font-semibold`}>{n(row.total)}</td>
        <td className="p-2 text-xs whitespace-nowrap text-muted-foreground">{row.expires}</td>
        <td className="p-2 text-xs whitespace-nowrap text-muted-foreground">{row.time}</td>
        <td className="p-2">
          <Button type="button" size="sm" variant="ghost" aria-expanded={expanded} onClick={onToggle}>{expanded ? B.hide : B.details}</Button>
        </td>
      </tr>
      {expanded && (
        <tr className="bg-muted/20">
          <td colSpan={HEADS.length + 2} className="p-3 sm:p-4">
            <div className="sticky left-3 max-w-[calc(100vw-4rem)] sm:max-w-3xl">{row.detail}</div>
          </td>
        </tr>
      )}
    </Fragment>
  )
}
