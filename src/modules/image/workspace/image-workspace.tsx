'use client'


import { useEffect } from 'react'

import { trackTemplateView } from '@/core/analytics/browser'
import { useOfferedTemplate } from '@/core/templates/offered-toggles'
import { useReveal } from '@/core/ui/reveal'

import { isSlotTemplate } from '../catalogue/catalogue-template'
import type { TrackedJob } from '../generation/job-model'
import { retryJob, setWorkspaceJobs } from '../generation/job-store'
import { useJob, useWorkspaceJobs } from '../generation/use-jobs'
import { useWatchJobs } from '../generation/watched'
import { useBatchRefusal } from '../batch/use-batch-refusal'
import { MatrixEntry } from '../matrix/matrix-entry'
import { BatchProgressView } from './batch-progress-view'
import { FormAction } from './form-action'
import { GeneratingView } from './generating-view'
import { JobAnnouncer } from './job-announcer'
import { FailureView, SuccessView } from './settled-views'
import { useWorkspaceDraft, type DraftInput } from './use-workspace-draft'
import { WorkspaceForm } from './workspace-form'
import { WorkspaceStage } from './workspace-stage'
import type { CreateShareAction } from '../work-share/share-types'
import { useGenerateChoice } from './generate-choice'


// editable: editing is on (T30), so the done view offers "Edit this photo". shareLink: the Photos
// 作品集分享 action (modules cannot import app/ code), for 「分享」 on the finished result.
export type WorkspaceProps = DraftInput & { shareText: string; editable: boolean; shareLink?: CreateShareAction }

// The workspace page, the full-page form of the creation dialog (T38, DESIGN §6.9 item 2): form
// → developing → done or failed. One photo keeps the single-photo views; a batch (T28, Pro and
// Max) develops as a list. The jobs live in the generation store, so leaving this page does not
// stop them; Photos shows them. Which jobs this workspace shows lives there too, so a browser
// refresh, or Generate in the dialog, lands on the developing view or result, not the form.
// From lg up the form is the left column and the stage the right (B comp workspace.html).
export function ImageWorkspace({ shareText, editable, shareLink, ...given }: WorkspaceProps) {
  // No dish name while the food switch is off (offered-toggles.tsx).
  const template = useOfferedTemplate(given.template)
  const input = { ...given, template }
  const { tier, concurrency } = input
  const draft = useWorkspaceDraft(input)
  const jobIds = useWorkspaceJobs(template.id)
  const single = useJob(jobIds.length === 1 ? (jobIds[0] ?? null) : null)
  // Settling here shows its result in place: no app-wide toast for these (generation/watched.ts).
  useWatchJobs(jobIds)
  const reveal = useReveal<HTMLDivElement>()
  // template_view (T74, ARCHITECTURE §16.2): once per template the workspace opens on.
  const { id: templateId, category } = template
  useEffect(() => trackTemplateView({ id: templateId, category }, 'workspace'), [templateId, category])

  const refusal = useBatchRefusal()
  const choice = useGenerateChoice({
    template, draft,
    onStart: (pool) => void draft.start(pool).then((error) => {
      if (error) refusal.handle(error)
      else window.scrollTo({ top: 0 })
    }),
  })
  const generate = choice.request
  // retryJob puts the new job where the failed one was in this workspace's list.
  const retry = (id: string) => void retryJob(id, concurrency.limit)
  const backToForm = (clearPhotos: boolean) => {
    if (clearPhotos) draft.photos.clear()
    setWorkspaceJobs(template.id, [])
  }

  // A batch reads its own progress out (BatchProgressView); one photo through JobAnnouncer, which
  // stays mounted while the views below swap.
  if (jobIds.length > 1) return <BatchProgressView ids={jobIds} limit={concurrency.limit} onRetry={retry} onMakeMore={() => backToForm(true)} />
  const announce = <JobAnnouncer job={single} />
  if (single && (single.status === 'queued' || single.status === 'running')) return <>{announce}<GeneratingView job={single} /></>
  if (single) return <>{announce}<SingleJobView job={single} shareText={shareText} editable={editable} shareLink={shareLink} onRetry={() => retry(single.id)} onBack={backToForm} /></>
  return (
    <>
    {announce}
    <div className="lg:grid lg:grid-cols-[minmax(380px,440px)_minmax(0,1fr)] lg:items-start lg:gap-x-12 lg:px-(--gutter)">
      <div ref={reveal} className="min-w-0 px-(--gutter) lg:px-0">
        <WorkspaceForm
          template={template}
          balance={draft.choice.balance}
          tier={tier}
          photos={draft.photos}
          slots={draft.slots}
          values={draft.values}
          onChange={draft.change}
          again={input.again}
          examples={draft.fromExamples}
          photoExtra={<MatrixLink template={template} tier={tier} />}
        />
        <FormAction
          state={draft.state}
          resolution={draft.values.resolution}
          batch={draft.photos.batchMax > 1}
          addFirst={draft.missingPhoto ? template.creditsCost[draft.values.resolution] : null}
          limit={concurrency.limit}
          error={refusal.message(draft.error)}
          privateOnly={template.privateOnly}
          examplesLeft={draft.examplesLeft}
          onGenerate={generate}
          orgOnly={draft.choice.orgOnly}
          chooseTier={choice.chooseTier}
        />
        {choice.dialog}
      </div>
      <WorkspaceStage template={template} photo={draft.photos.photos[0] ?? null} />
    </div>
    </>
  )
}

// Under the photos: the way to several templates at once (T107), locked below Max.
function MatrixLink({ template, tier }: Pick<WorkspaceProps, 'template' | 'tier'>) {
  if (template.photoInput === 'none' || isSlotTemplate(template)) return null
  return <MatrixEntry tier={tier} templateId={template.id} className="mt-3" />
}

type SingleProps = { job: TrackedJob; shareText: string; editable: boolean; shareLink?: CreateShareAction; onRetry(): void; onBack(clearPhotos: boolean): void }

// One photo, settled: done or failed (DESIGN §4.4).
function SingleJobView({ job, shareText, editable, shareLink, onRetry, onBack }: SingleProps) {
  if (job.status === 'succeeded') return <SuccessView job={job} shareText={shareText} editable={editable} shareLink={shareLink} onAgain={() => onBack(false)} />
  return <FailureView job={job} onRetry={onRetry} onNewPhoto={() => onBack(true)} onEditWords={() => onBack(false)} />
}
