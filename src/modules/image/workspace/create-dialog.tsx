'use client'


import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { batchMaxFor } from '@/core/billing/tier-limits'
import { useRouter } from '@/core/i18n'
import { navTypesFor } from '@/core/ui/nav-motion'

import { matchesStore } from '@/core/store-profile'

import { FormWeeklyTools } from '../again/form-weekly-tools'
import { useFormWeekly } from '../again/use-form-weekly'
import { CatalogueFormStatus } from '../catalogue/catalogue-form-status'
import { isSlotTemplate, type CatalogueTemplate } from '../catalogue/catalogue-template'
import { preloadBatchDialog } from '../matrix/batch-dialog-slot'
import { openBatch } from '../matrix/batch-query'
import { isCompareSample } from '../catalogue/template-sample'
import { useCatalogueForms } from '../catalogue/use-catalogue-forms'
import { ZoomableSample } from '../catalogue/zoomable-sample'
import { ShareButton } from '../share/share-button'
import { FavoriteButton } from '../favorites/favorite-button'
import { CreateSheet } from './create-sheet'
import { FormAction } from './form-action'
import { PendingCatalogueForm } from './pending-catalogue-form'
import { useSubmitOnce } from './use-submit-once'
import { useWarmRoute } from './use-warm-route'
import { useWorkspaceDraft, type CreateContext } from './use-workspace-draft'
import { WorkspaceForm } from './workspace-form'
import { useGenerateChoice } from './generate-choice'


export type { CreateContext }

type Props = CreateContext & { template: CatalogueTemplate | null; onClose(): void; returnFocus?(): HTMLElement | null }

// Tapping a template opens this straight away (DESIGN §6.9 item 2: no "use this template?"
// step): the template's sample on one side and the creation form on the other, the same form
// the workspace page renders. Generate queues the photo and goes to that template's workspace
// page, which shows it developing; the jobs run in the app-wide generation store, so the move
// does not interrupt them.
export function CreateDialog({ template, onClose, ...context }: Props) {
  // The last template stays mounted while the dialog closes, so its closing motion can play.
  const [shown, setShown] = useState(template)
  if (template && template !== shown) setShown(template)
  // A new template starts a new draft: the body remounts per template.
  return shown ? <CreateBody key={shown.id} template={shown} open={template !== null} onClose={onClose} {...context} /> : null
}

type BodyProps = CreateContext & { template: CatalogueTemplate; open: boolean; onClose(): void; returnFocus?(): HTMLElement | null }

function CreateBody(props: BodyProps) {
  const forms = useCatalogueForms([props.template])
  const template = forms.fill(props.template)
  if (template.formDeferred && (template.hasDeferredSlots || template.hasDeferredGroups)) {
    return <PendingCatalogueForm {...props} failed={forms.failed} retry={forms.retry} />
  }
  return <CreateForm {...props} template={template} forms={forms} />
}

function CreateForm({ template, open, onClose, returnFocus, forms, ...context }: BodyProps & { forms: ReturnType<typeof useCatalogueForms> }) {
  const t = useTranslations('app.template')
  const router = useRouter()
  const draft = useWorkspaceDraft({ template, ...context, single: true })
  const workspace = `/generate/${template.id}`
  const weekly = useFormWeekly(template, draft, [template.id])
  // Generate moves to the template's workspace page, kept prefetched while the dialog is open.
  useWarmRoute(workspace, open)
  // A slot template is single-run only (§5.1e): no way to a batch.
  const batch = batchMaxFor(context.tier, context.batch) > 1 && template.photoInput !== 'none' && !isSlotTemplate(template) && draft.photos.photos.length === 0
  const tall = isCompareSample(template)
  const submitOnce = useSubmitOnce(open)
  const choice = useGenerateChoice({
    template, draft, nested: true,
    onStart: (pool) => {
      // The dialog stays on screen while it closes: a second press must not queue a second photo.
      if (!submitOnce()) return
      void draft.start(pool)
      onClose()
      router.push(workspace, { transitionTypes: navTypesFor(workspace) })
    },
  })
  const generate = choice.request
  return (
    <CreateSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      returnFocus={returnFocus}
      title={template.name}
      description={[template.categoryName, template.description].filter(Boolean).join(' · ')}
      hint={t(tall ? 'hintCompare' : 'hintPair')}
      tall={tall}
      share={<ShareButton template={template} />}
      folded={draft.photos.photos.length > 0}
      sample={
        <div className="relative max-md:h-full">
          <ZoomableSample template={template} className="max-md:h-full max-md:aspect-auto" />
          {/* The save heart (T83) takes the right corner the Phone / AI tags leave free. */}
          <FavoriteButton template={template} surface="create_dialog" className={tall ? 'right-1 bottom-1' : 'top-1 right-1'} />
        </div>
      }
      form={<>
        {forms.ready ? <FormWeeklyTools weekly={weekly} names={{ [template.id]: template.name }} storeFields={matchesStore(template.copyFields)} /> : null}
        <WorkspaceForm
          template={template}
          balance={draft.choice.balance}
          tier={context.tier}
          photos={draft.photos}
          slots={draft.slots}
          values={draft.values}
          onChange={draft.change}
          surface="create_dialog"
          examples={draft.fromExamples}
          detailsStatus={!forms.ready && <CatalogueFormStatus failed={forms.failed} retry={forms.retry} />}
          photoExtra={batch ? <BatchLink templateId={template.id} onGo={onClose} /> : null}
        />
      </>}
      bar={<>
        <FormAction state={draft.state} resolution={draft.values.resolution} batch={draft.photos.batchMax > 1} onGenerate={generate} placement="sheet" limit={context.concurrency.limit} privateOnly={template.privateOnly} examplesLeft={draft.examplesLeft} orgOnly={draft.choice.orgOnly} chooseTier={choice.chooseTier} />
        {choice.dialog}
      </>}
    />
  )
}

// Pro and Max can run this template on several photos: in Batch create, which opens over Create
// with it already chosen once this dialog has closed (Owner 2026-11-12: one creation screen for
// batches, a dialog, never another page).
export function BatchLink({ templateId, onGo }: { templateId: string; onGo(): void }) {
  const t = useTranslations('app.workspace.batch')
  const go = () => {
    onGo()
    openBatch([templateId])
  }
  return (
    <button type="button" onClick={go} onPointerEnter={preloadBatchDialog} className="press mt-2 inline-flex min-h-11 items-center gap-0.5 text-caption font-medium text-foreground hover:underline hover:underline-offset-3">
      {t('onPage')}
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 text-primary" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  )
}
