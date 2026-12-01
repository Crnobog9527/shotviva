'use client'

import { useTranslations } from 'next-intl'

import type { CreditPool } from '@/core/billing/pools'

import type { CatalogueTemplate } from '../catalogue/catalogue-template'
import { ResolutionPicker } from './option-pickers'
import { templateOptions } from './output-choice'
import { PoolChoiceSheet } from './pool-sheet'
import type { WorkspaceDraft } from './use-workspace-draft'

// The generate dialog's sheet (generate-choice.tsx): loaded on the first Generate that opens it,
// so the forms that never need it (and Photos' first load) do not carry it.

// Remove watermark (paidOnly) counts paid credits only, as the action bar does.
export function spendable(draft: WorkspaceDraft) {
  return draft.paidOnly ? { ...draft.choice.balance, free: 0 } : draft.choice.balance
}

type SheetProps = {
  open: boolean
  onOpenChange(open: boolean): void
  template: CatalogueTemplate
  draft: WorkspaceDraft
  pickTier: boolean
  nested: boolean
  onConfirm(pool: CreditPool): void
}

// On a phone the resolution is picked here too, above the credits (pool-sheet.tsx).
export function GenerateSheet({ open, onOpenChange, template, draft, pickTier, nested, onConfirm }: SheetProps) {
  const t = useTranslations('app.generateDialog')
  const { state, values } = draft
  const credits = { state, balance: draft.choice.balance, orgOnly: draft.choice.orgOnly, privateOnly: template.privateOnly === true }
  return (
    <PoolChoiceSheet open={open} onOpenChange={onOpenChange} description={template.name} credits={credits} nested={nested} onConfirm={onConfirm}>
      {pickTier ? (
        <section aria-labelledby="gen-res-h" className="pt-4">
          <h3 id="gen-res-h" className="mb-3 text-label font-semibold">{t('resolution')}</h3>
          <ResolutionPicker options={templateOptions(template)} aspect={values.aspect} photoRatio={draft.photos.photos[0]?.originalRatio}
            value={values.resolution} costs={template.creditsCost} balance={spendable(draft)} onChange={(resolution) => draft.change({ resolution })} choice />
        </section>
      ) : null}
    </PoolChoiceSheet>
  )
}
