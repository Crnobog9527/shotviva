'use client'

import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'

import type { CreditPool } from '@/core/billing/pools'
import { useMediaQuery } from '@/core/ui/use-media-query'

import type { CatalogueTemplate } from '../catalogue/catalogue-template'
import { canAfford } from './cta-state'
import { templateOptions } from './output-choice'
import type { WorkspaceDraft } from './use-workspace-draft'

const GenerateSheet = dynamic(() => import('./generate-sheet').then((m) => m.GenerateSheet), { ssr: false })

// Remove watermark (paidOnly) counts paid credits only, as the action bar does (generate-sheet.tsx).
const spendable = (draft: WorkspaceDraft) => (draft.paidOnly ? { ...draft.choice.balance, free: 0 } : draft.choice.balance)

// The generate dialog (Owner 2026-11-29, DESIGN §4.3 step 6, ARCHITECTURE §6.1 「扣费规则」). One
// sheet, in this order: the resolution (phones only: the form leaves it out below md), the kind of
// credits (only when both pools cover the run, neither picked in advance), then Generate. On a
// desktop it opens only to ask which credits; when one pool covers the run the run starts at once
// with that pool sent as the choice.
// onStart: starts the run with the chosen pool. Called from the render the confirm happens in, so it
// sees the tier the user just picked in the sheet (never the draft of the moment Generate opened it).
type Options = { template: CatalogueTemplate; draft: WorkspaceDraft; nested?: boolean; onStart(pool: CreditPool): void }

export function useGenerateChoice({ template, draft, nested = false, onStart }: Options) {
  const phone = !useMediaQuery('(min-width: 768px)')
  const [open, setOpen] = useState(false)
  // Each opening starts with no pool picked (never picked in advance), and confirms once.
  const [opening, setOpening] = useState(0)
  const confirmed = useRef(false)
  const tiers = templateOptions(template).resolutions
  const pickTier = phone && tiers.length > 1
  const { state } = draft
  const balance = spendable(draft)
  // On a phone the tier is picked in the sheet, so Generate opens it whenever some tier is affordable.
  const count = state.kind === 'generate' || state.kind === 'get-credits' ? state.count : 1
  const someTier = tiers.some((tier) => canAfford(balance, (template.creditsCost[tier] ?? Infinity) * count))
  const request = () => {
    if (!pickTier && state.kind === 'generate' && state.pools.length === 1) return onStart(state.pools[0]!)
    confirmed.current = false
    setOpening((n) => n + 1)
    setOpen(true)
  }
  const confirm = (pool: CreditPool) => {
    if (confirmed.current) return
    confirmed.current = true
    setOpen(false)
    onStart(pool)
  }
  // Mounted from the first opening on, so the sheet's code loads only when someone needs it.
  const dialog = opening === 0 ? null : <GenerateSheet key={opening} open={open} onOpenChange={setOpen} template={template} draft={draft} pickTier={pickTier} nested={nested} onConfirm={confirm} />
  return { request, dialog, chooseTier: pickTier && someTier }
}
