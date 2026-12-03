'use client'

import { Button } from '@/core/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'
import type { ProviderFloors } from '@/core/templates/provider-pricing'

import { bulkEditFailures, bulkMarginWarnings, isEmptyPatch } from '../templates/bulk-edit-rules'
import type { AdminTemplate } from '../templates/types'
import { BulkEditFields } from './bulk-edit-fields'
import { bulkModelFailures } from './bulk-model-check'
import { BulkEditReview } from './bulk-edit-review'
import type { ImageProviderOption } from '../image-provider-field'
import type { CategoryOption } from './category-field'
import { readBulkEdit } from './bulk-edit-state'
import { bulkEditCopy as COPY } from './copy'
import type { BulkEditState } from './use-bulk-edit'

type Props = {
  edit: BulkEditState
  // The ticked templates batch edit applies to, and the system ones it leaves out.
  templates: AdminTemplate[]
  skipped: AdminTemplate[]
  floor: ProviderFloors
  providers: readonly ImageProviderOption[]
  categories: readonly CategoryOption[]
}

// Batch edit (T79): fill in what changes → review the changes, the templates and any that
// would fail → one all-or-nothing save.
export function BulkEditDialog({ edit, templates, skipped, floor, providers, categories }: Props) {
  const { patch, problems } = readBulkEdit(edit.values)
  const empty = isEmptyPatch(patch) || templates.length === 0
  const invalid = Object.keys(problems).length > 0
  // The server's list when it refused; until then, the same rules run here.
  const failures = edit.failures ?? [...bulkEditFailures(templates, patch, floor), ...bulkModelFailures(templates, patch, providers)]
  const marginWarnings = bulkMarginWarnings(templates, patch, floor)
  const reviewing = edit.step === 'review'
  return (
    <Dialog open={edit.open} onOpenChange={(open) => !open && !edit.pending && edit.close()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{reviewing ? COPY.reviewTitle(templates.length) : COPY.title(templates.length)}</DialogTitle>
          <DialogDescription>{COPY.hint}</DialogDescription>
        </DialogHeader>
        <SkippedNote skipped={skipped} none={templates.length === 0} />
        {reviewing ? (
          <BulkEditReview providers={providers} templates={templates} patch={patch} failures={failures} marginWarnings={marginWarnings} floor={floor} categories={categories} />
        ) : (
          <BulkEditFields providers={providers} values={edit.values} problems={problems} categories={categories} onChange={edit.setValues} />
        )}
        {edit.error ? (
          <p role="alert" className="text-destructive text-sm">
            {edit.error}
          </p>
        ) : null}
        {reviewing ? null : <NothingYet show={templates.length > 0 && empty && !invalid} />}
        <BulkEditFooter
          edit={edit}
          canReview={!empty && !invalid}
          canSave={failures.length === 0}
          onSave={() => edit.save(templates.map((template) => template.id), patch)}
          count={templates.length}
        />
      </DialogContent>
    </Dialog>
  )
}

type FooterProps = { edit: BulkEditState; canReview: boolean; canSave: boolean; onSave: () => void; count: number }

function BulkEditFooter({ edit, canReview, canSave, onSave, count }: FooterProps) {
  const reviewing = edit.step === 'review'
  return (
    <DialogFooter>
      <Button variant="outline" disabled={edit.pending} onClick={reviewing ? edit.back : edit.close}>
        {reviewing ? COPY.back : COPY.cancel}
      </Button>
      {reviewing ? (
        <Button disabled={edit.pending || !canSave} onClick={onSave}>
          {COPY.confirm(count)}
        </Button>
      ) : (
        <Button disabled={!canReview} onClick={edit.review}>
          {COPY.next}
        </Button>
      )}
    </DialogFooter>
  )
}

// Ticked system templates are left out of the batch, and said so (review of #288).
function SkippedNote({ skipped, none }: { skipped: AdminTemplate[]; none: boolean }) {
  if (skipped.length === 0) return null
  const names = skipped.map((template) => `「${template.name}」`).join('、')
  return <p className="text-muted-foreground text-sm">{none ? COPY.noneEditable : COPY.skipped(names)}</p>
}

function NothingYet({ show }: { show: boolean }) {
  return show ? <p className="text-muted-foreground text-sm">{COPY.nothing}</p> : null
}
