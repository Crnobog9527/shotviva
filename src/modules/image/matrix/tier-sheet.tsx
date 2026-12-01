'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import type { Resolution } from '@/core/templates/output-options'
import { cn } from '@/core/ui/cn'
import { ResponsiveSheet } from '@/core/ui/responsive-sheet'

import { CheckBox } from './check-box'

export type TierChoice = { tier: Resolution; credits: number }

type Props = {
  open: boolean
  onOpenChange(open: boolean): void
  title: string
  description: string
  choices: readonly TierChoice[]
  current: Resolution | null
  // A single result: "the other N of this template too", and skip / bring back.
  others?: number
  removed?: boolean
  onPick(tier: Resolution, alsoOthers: boolean): void
  onSkip?(skip: boolean): void
}

// Picking a result's tier, or the whole batch's (Owner 2026-11-28). Each tier says what it is for;
// the batch's one pool pays any of them (2051). Only tiers the template's model makes and the admin
// sells are listed, 1K included.
export function TierSheet({ open, onOpenChange, title, description, choices, current, others = 0, removed = false, onPick, onSkip }: Props) {
  const t = useTranslations('app.matrix.review')
  const [also, setAlso] = useState(false)
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={title} description={description} nested>
      {others > 0 ? (
        <button type="button" onClick={() => setAlso((on) => !on)} aria-pressed={also} className="mt-3 flex min-h-11 items-center gap-2.5 text-left text-label">
          <CheckBox state={also ? 'on' : 'off'} />
          {t('alsoTemplate', { count: others })}
        </button>
      ) : null}
      <div className="mt-3 grid gap-2">
        {choices.map((choice) => <TierOption key={choice.tier} choice={choice} chosen={!removed && current === choice.tier} onPick={() => onPick(choice.tier, also)} />)}
      </div>
      {onSkip ? (
        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-caption text-muted-foreground">{t(removed ? 'restoreLine' : 'skipLine')}</span>
          <button type="button" onClick={() => onSkip(!removed)} className="press hairline h-9 rounded-full bg-wash px-3.5 text-caption font-medium text-bone-dim hover:text-foreground">
            {t(removed ? 'restore' : 'skip')}
          </button>
        </div>
      ) : null}
    </ResponsiveSheet>
  )
}

function TierOption({ choice, chosen, onPick }: { choice: TierChoice; chosen: boolean; onPick(): void }) {
  const t = useTranslations('app.matrix.review')
  const tiers = useTranslations('app.tiers')
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onPick}
      className={cn('press grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-[16px] px-3.5 py-3 text-left', chosen ? 'chosen' : 'hairline bg-card')}
    >
      <span className="text-[20px] leading-none font-semibold tracking-[-0.01em]">{choice.tier.toUpperCase()}</span>
      <span className="min-w-0">
        <b className="block text-label font-semibold">{tiers(`${choice.tier}.use`)}</b>
        <span className="block text-caption text-muted-foreground">{tiers(`${choice.tier}.plain`)}</span>
      </span>
      <span className="text-right">
        <span className="block font-mono text-label">{choice.credits}</span>
        <span className="block text-caption text-muted-foreground">{t('credits')}</span>
      </span>
    </button>
  )
}
