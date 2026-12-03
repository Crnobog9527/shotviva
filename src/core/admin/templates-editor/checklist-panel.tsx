'use client'

import { Check, Circle, CircleHelp, Minus } from 'lucide-react'

import { Button } from '@/core/ui/button'
import { cn } from '@/core/ui/cn'

import { checklistCopy as copy } from './checklist-copy'
import { goToSection } from './editor-sections'
import type { OpenSections } from './open-sections'
import { missingRequired, type CheckItem, type CheckState, type CheckTarget } from './template-checklist'

const ICON = { done: Check, todo: Circle, unknown: CircleHelp, na: Minus } as const
const TONE: Record<CheckState, string> = {
  done: 'text-emerald-700 dark:text-emerald-400', todo: 'text-amber-700 dark:text-amber-400', unknown: 'text-muted-foreground', na: 'text-muted-foreground',
}
const BUTTON: Record<CheckTarget['kind'], string> = { section: copy.goSection, save: copy.goSave, list: copy.goList }

type Props = { items: readonly CheckItem[]; sections: OpenSections; onSave: () => void; onList: () => void; disabled: boolean }

// The 缺项清单 at the top of the editor: every step the screens force, its state, and for an open
// one what to do and a button to that part. Always shown, so the order is visible before 上架
// is refused.
export function ChecklistPanel({ items, sections, onSave, onList, disabled }: Props) {
  const go = (target: CheckTarget) => {
    if (target.kind === 'section') goToSection(sections, target.section)
    else if (target.kind === 'save') onSave()
    else onList()
  }
  return (
    <section aria-label={copy.title} data-testid="template-checklist" className="grid gap-2 rounded-lg border p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-semibold">{copy.title}</h3>
        <p className="text-muted-foreground text-xs">{missingRequired(items).length === 0 ? copy.allDone : copy.basis}</p>
      </header>
      <ol className="grid gap-1.5">
        {items.map((item, index) => <ChecklistLine key={item.id} item={item} index={index} disabled={disabled} onGo={go} />)}
      </ol>
    </section>
  )
}

function ChecklistLine({ item, index, disabled, onGo }: { item: CheckItem; index: number; disabled: boolean; onGo: (target: CheckTarget) => void }) {
  const Icon = ICON[item.state]
  const stateText = copy[item.state]
  return (
    <li data-check={item.id} data-state={item.state} className="flex items-start gap-2 text-sm">
      <Icon className={cn('mt-0.5 size-4 shrink-0', TONE[item.state])} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <span className={item.state === 'todo' ? 'font-medium' : undefined}>{`${index + 1}. ${copy.labels[item.id]}`}</span>
        <span className="sr-only">{`：${stateText}`}</span>
        {item.optional ? <span className="text-muted-foreground ml-1.5 text-xs">{copy.optional}</span> : null}
        {item.state === 'unknown' ? <span className="text-muted-foreground ml-1.5 text-xs">{copy.unknown}</span> : null}
        {item.text ? <p className={cn('text-xs', item.state === 'todo' ? 'text-foreground/80' : 'text-muted-foreground')}>{item.text}</p> : null}
      </div>
      {item.target && item.state !== 'done' ? (
        <Button type="button" variant="outline" size="xs" disabled={disabled && item.target.kind === 'save'} onClick={() => onGo(item.target!)}>
          {BUTTON[item.target.kind]}
        </Button>
      ) : null}
    </li>
  )
}
