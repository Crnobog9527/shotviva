'use client'

import { orgBalance } from '@/core/billing/pools'
import dynamic from 'next/dynamic'
import { useState } from 'react'

import type { CatalogueTemplate } from '../catalogue/catalogue-template'
import type { PickerBrowse } from '../catalogue/picker-browse'
import { batchCaps } from '../gated/feature-access'
import type { CreateContext } from '../workspace/create-dialog'
import { closeBatch, useBatchQuery } from './batch-query'

// The dialog (form, grid, results, ZIP) and the guide are their own chunks, fetched the first
// time Batch create opens or its card is touched, never in Create's first load
// (scripts/js-budget.json).
const loadDialog = () => import('./batch-dialog').then((m) => m.BatchDialog)
const BatchDialog = dynamic(loadDialog, { ssr: false })
const FeatureGuide = dynamic(() => import('../gated/feature-intro').then((m) => m.FeatureGuide), { ssr: false })

export const preloadBatchDialog = () => void loadDialog()

type Props = { templates: readonly CatalogueTemplate[]; browse: PickerBrowse | null; create: CreateContext }

// Where Batch create lives on Create: opened by ?batch=1 (the card, a template's "Use Batch
// create", a workspace's link, a refresh with it open). Below Pro the same address opens the
// intro that leads to the paywall on Pro instead (the card itself never sends them here).
export function BatchDialogSlot({ templates, browse, create }: Props) {
  const query = useBatchQuery()
  // Once opened it stays mounted, so closing plays its motion and keeps the draft.
  const [mounted, setMounted] = useState(query.open)
  if (query.open && !mounted) setMounted(true)
  if (!mounted) return null
  if (!batchCaps(create.tier, create.batch)) {
    return <FeatureGuide tab="batch" tier={create.tier} upgrade="pro" open={query.open} onOpenChange={(open) => !open && closeBatch()} />
  }
  return (
    <BatchDialog
      open={query.open}
      onClose={closeBatch}
      requested={query.templateIds}
      templates={templates}
      browse={browse}
      // A batch never takes personal free credits; an org member's uses the org's shares (§6.5,
      // 2051). The page's read decides; without it, the paid credits alone.
      balance={create.batchBalance ?? { paid: (create.poolChoice ? orgBalance(create.poolChoice) : create.balance).paid, free: 0 }}
      tier={create.tier}
      batch={create.batch}
      limit={create.concurrency.limit}
    />
  )
}
