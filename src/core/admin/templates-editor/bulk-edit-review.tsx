'use client'

import { bulkPriceRows, describeFailure, describePatch, type BulkEditFailure, type BulkEditPatch, type BulkMarginWarning } from '../templates/bulk-edit-rules'
import type { ProviderFloors } from '@/core/templates/provider-pricing'
import { BulkPriceDiff } from './bulk-edit-diff'
import type { ImageProviderOption } from '../image-provider-field'
import type { AdminTemplate } from '../templates/types'
import { categoryChoices, type CategoryOption } from './category-options'
import { bulkEditCopy as COPY } from './copy'

type Props = { providers: readonly ImageProviderOption[]; templates: AdminTemplate[]; patch: BulkEditPatch; failures: BulkEditFailure[]; marginWarnings?: BulkMarginWarning[]; categories: readonly CategoryOption[]; floor: ProviderFloors }

// The confirm step (T79): what changes, on which templates, and every template that would fail
// the floor or the web rules (the whole batch is then refused).
export function BulkEditReview({ templates, patch, failures, marginWarnings = [], categories, providers, floor }: Props) {
  const categoryName = (key: string) => categoryChoices(categories).find(node => node.key === key)?.label ?? key
  const offWeb = patch.visibleIn !== undefined && !patch.visibleIn.includes('web')
  const prices = priceRowsFor(templates, patch, floor)
  const featured = offWeb ? templates.filter((template) => template.featuredRank !== null) : []
  return (
    <div className="grid gap-3 text-sm">
      <div>
        <p className="font-medium">{COPY.changes}</p>
        <ul className="mt-1 list-disc pl-5">
          {describePatch(patch, categoryName, id => providers.find(p => p.id === id)?.model ?? id).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      {prices.length > 0 ? <BulkPriceDiff rows={prices} /> : null}
      {failures.length > 0 ? <FailureList failures={failures} /> : null}
      {marginWarnings.length > 0 ? <MarginWarnings warnings={marginWarnings} /> : null}
      {featured.length > 0 ? (
        <p className="text-amber-700">{COPY.featuredNote(featured.map((t) => `「${t.name}」`).join('、'))}</p>
      ) : null}
      <div>
        <p className="font-medium">{COPY.templates(templates.length)}</p>
        <ul className="mt-1 max-h-48 overflow-y-auto rounded-md border p-3">
          {templates.map((template) => (
            <li key={template.id} className="flex justify-between gap-3 py-0.5">
              <span className="min-w-0 truncate">{template.name}</span>
              <span className="text-muted-foreground font-mono text-xs">{template.id}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function FailureList({ failures }: { failures: BulkEditFailure[] }) {
  const count = new Set(failures.map((failure) => failure.id)).size
  return (
    <div role="alert" className="text-destructive rounded-md border border-current/30 p-3">
      <p className="font-medium">{COPY.failuresTitle(count)}</p>
      <ul className="mt-1 list-disc pl-5">
        {failures.map((failure, index) => (
          <li key={`${failure.id}-${index}`}>
            「{failure.name}」<span className="font-mono text-xs opacity-80">{failure.id}</span>：{describeFailure(failure)}
          </li>
        ))}
      </ul>
    </div>
  )
}

const pct = (fraction: number) => `${Math.floor(fraction * 100 + 1e-9)}%`

// Advice only (1568): the batch can still be saved.
function MarginWarnings({ warnings }: { warnings: BulkMarginWarning[] }) {
  return (
    <div data-margin-low="true" className="rounded-md border border-amber-500/40 p-3 text-amber-700 dark:text-amber-400">
      <p className="font-medium">{`${new Set(warnings.map(w => w.id)).size} 个模板低于目标毛利（只是提醒，可以保存）`}</p>
      <ul className="mt-1 list-disc pl-5">
        {warnings.map(w => (
          <li key={`${w.id}-${w.resolution}`}>
            「{w.name}」{w.resolution.toUpperCase()}：最坏毛利 {pct(w.margin)}（目标 {pct(w.target)}）
          </li>
        ))}
      </ul>
    </div>
  )
}

// Only an edit that touches a tier price or stops a tier has a before -> after to show.
const priceRowsFor = (templates: AdminTemplate[], patch: BulkEditPatch, floor: ProviderFloors) =>
  patch.creditsCost || patch.closeResolutions?.length ? bulkPriceRows(templates, patch, floor) : []
