'use client'

import { useEffect, useRef, useState } from 'react'

import { defaultTier, orgBalance, type Balance, type CreditPool, type PoolChoiceOffer } from '@/core/billing/pools'
import { batchMaxFor, type BatchLimits } from '@/core/billing/tier-limits'
import type { MembershipTier } from '@/core/config'

import type { AgainStart } from '../again/again-start'
import { allowsNoPhoto, isSlotTemplate, slotsOfTemplate, type CatalogueTemplate } from '../catalogue/catalogue-template'
import { photoNameFor, preflightBatch, preflightCells, withPreflight, type PreflightError } from '../batch/preflight'
import { enqueueJobs, setWorkspaceJobs, type StartInput } from '../generation/job-store'
import { useJobs } from '../generation/use-jobs'
import { slotStartInput, startInputs, withPool } from './batch-request'
import { rememberTemplate } from './pending-template'
import { chosenAspect, closestResolution, hasOutputOptions, selectedAspect, templateOptions } from './output-choice'
import { ctaState, type CtaState } from './cta-state'
import { missingRequiredCopy } from './text-fields'
import { copyExamples, examplesLeft } from './copy-examples'
import type { ReadyPhoto } from './photo-batch'
import { usePhotoBatch, useSlotPhotos, type PhotoBatch, type SlotPhotos } from './use-photo-batch'
import type { FormValues } from './workspace-form'
import { noteShareGenerate } from '../share/share-attribution'

export type DraftInput = {
  template: CatalogueTemplate
  balance: Balance
  // effective_tier() from the server (an unbanned admin counts as Max): decides batchMax (TIER_LIMITS); null is Starter.
  tier: MembershipTier | null
  // From the server: effective_limits()' batch part (an org can lift a member past their tier,
  // ARCHITECTURE §6.5). Absent: the tier table decides.
  batch?: BatchLimits | null
  // From the server: the account's concurrency (TIER_LIMITS) and the jobs running at render
  // time, so photos started in another tab count too.
  concurrency: { limit: number; runningIds: string[] }
  // Make again from a finished work (T40, workspace page only): its settings, and its photos
  // when they were kept with it.
  again?: AgainStart | null
  // The creation dialog takes one photo; a batch is added on the workspace page (DESIGN §6.9
  // item 2).
  single?: boolean
  // 在职成员只用企业积分 (§6.5): an active org member's org shares; null/absent: not a member.
  poolChoice?: PoolChoiceOffer | null
  // What a batch (two or more photos) can spend (readBatchBalance, 2051): never personal free
  // credits; an org member's org shares. Absent: the paid credits below, nothing free.
  batchBalance?: Balance
  // Signed out on the public template panel: picked photos stay in this browser (no upload, no
  // job; its primary is the sign-up button).
  local?: boolean
  // A photo picked before the form opened (the home card's Upload photo): added once, as a pick.
  initialFile?: File | null
}

// What a creation dialog knows about the account (the page's request-time read), minus the template.
export type CreateContext = Omit<DraftInput, 'template'>

const DEFAULTS: FormValues = { aspect: 'original', resolution: '1k', note: '', copy: {}, toggles: {} }

// The creation form's state, one source for its two frames (T38, DESIGN §6.9 item 2): the
// dialog Create opens and the workspace page. Photos upload as they are picked; start() queues
// one job per ready photo in the generation store and makes them this template's workspace
// jobs, so the workspace page shows them developing (and after a refresh).
export function useWorkspaceDraft({ template, balance, tier, batch, concurrency, again = null, single = false, poolChoice, batchBalance, local, initialFile }: DraftInput) {
  const { photos, slots, slotted } = useDraftPhotos(template, batchMaxFor(tier, batch), single, again, local === true)
  useInitialFile(initialFile, photos)
  const choice = runSpend(orgSpend(poolChoice, balance), batchBalance, !isSlotTemplate(template) && photos.summary.planned > 1)
  const { options, values, change } = useOutputValues(template, again, choice.balance)
  useAgainOpensForm(template.id, again?.jobId)
  const running = useRunningCount(concurrency.runningIds)
  const { summary } = photos
  const paidOnly = again?.paidOnly === true
  const run = useDraftStart(template, concurrency.limit, again, photos.photos.map((photo) => photo.id).join(','))
  const needsRatio = summary.ready.some(({ photo }) => !chosenAspect(values.aspect, options, photo.originalRatio))
  const ready = (): CtaState => ctaState({
    balance: choice.balance,
    cost: template.creditsCost[values.resolution],
    tier: values.resolution,
    running,
    limit: concurrency.limit,
    ...photoCta(template, photos, slots, again),
    copyMissing: missingRequiredCopy(template.copyFields, values.copy),
    paidOnly,
  })
  const state: CtaState = formHold(run.checking || template.formDeferred === true, hasOutputOptions(options), needsRatio) ?? ready()
  // pool: the user's pick (generate-choice.tsx), sent with every job of the run (§6.1: every new
  // page sends one, also when only one pool covers it). Not one the run's state allows: nothing.
  const start = (pool: CreditPool) => {
    if (state.kind !== 'generate' || !state.pools.includes(pool)) return Promise.resolve(null)
    // A dialog that starts here then moves to the template's workspace page, whose pending view
    // draws this template's head before the server answers (pending-template.ts).
    rememberTemplate(template)
    if (slotted) return run.start(withPool(withAgainOf(slotInputs(template, values, slots), again), pool), [])
    return run.start(withPool(withAgainOf(startInputs(template, values, summary.ready), again), pool), summary.ready)
  }
  const changeValues = (next: Partial<FormValues>) => {
    run.clearError()
    change(next)
  }
  // A fresh form starts from the cover's text (copy-examples.ts); Make again keeps its own.
  const fromExamples = !again
  return {
    photos, slots, values, change: changeValues, state, start, choice, error: run.error, missingPhoto: again?.missing != null, paidOnly,
    fromExamples, examplesLeft: fromExamples ? examplesLeft(template.copyFields, values.copy) : [],
  }
}

// What holds the form before credits and photos are looked at: the batch check or a catalogue
// still loading, no size the template makes, a photo whose ratio no size fits.
function formHold(checking: boolean, hasOptions: boolean, needsRatio: boolean): CtaState | null {
  if (checking) return { kind: 'checking' }
  if (!hasOptions) return { kind: 'no-options' }
  return needsRatio ? { kind: 'need-size' } : null
}

// An org member spends the org's shares only (their own credits are frozen, §6.5): the paid share
// and this month's promotion share stand for the two pools. `balance` is what the action bar checks.
function orgSpend(offer: PoolChoiceOffer | null | undefined, balance: Balance) {
  return offer ? { balance: orgBalance(offer), orgOnly: true } : { balance, orgOnly: false }
}

// Two or more photos are a batch (2051): it spends the batch balance, never personal free credits.
function runSpend(single: ReturnType<typeof orgSpend>, batch: Balance | undefined, many: boolean) {
  return many ? { ...single, balance: batch ?? { paid: single.balance.paid, free: 0 } } : single
}

// Generate: one photo is queued at once, as it always was. Two or more go through the batch
// preflight first (T107); resolves to its refusal (the caller opens the paywall or says why),
// or null once the jobs are queued.
// A refusal belongs to the photos it was about (photoKey, their ids): adding or removing a
// photo clears it.
function useDraftStart(template: CatalogueTemplate, limit: number, again: AgainStart | null, photoKey: string) {
  const [checking, setChecking] = useState(false)
  const [refusal, setRefusal] = useState<{ error: PreflightError; photoKey: string } | null>(null)
  const error = refusal?.photoKey === photoKey ? refusal.error : null
  const setError = (next: PreflightError | null) => setRefusal(next ? { error: next, photoKey } : null)
  const queue = (inputs: StartInput[]) => {
    setWorkspaceJobs(template.id, enqueueJobs(inputs, limit))
    // The first photo from a template whose share link this browser opened (share-attribution.ts).
    noteShareGenerate(template.id)
    // A reload now comes back to these jobs, not to Make again's form (and copies nothing again).
    if (again) window.history.replaceState(null, '', window.location.pathname)
  }
  const start = (inputs: StartInput[], ready: readonly ReadyPhoto[]): Promise<PreflightError | null> => {
    setError(null)
    const cells = inputs.length > 1 ? preflightCells(inputs, ready.map(({ photo }, index) => photoNameFor(photo.name, index))) : null
    if (!cells) {
      queue(inputs)
      return Promise.resolve(null)
    }
    setChecking(true)
    return preflightBatch(cells).then((outcome) => {
      setChecking(false)
      if (!outcome.ok) {
        setError(outcome.error)
        return outcome.error
      }
      queue(withPreflight(inputs, outcome.result))
      return null
    })
  }
  return { checking, error, start, clearError: () => setError(null) }
}

function useOutputValues(template: CatalogueTemplate, again: AgainStart | null, balance: Balance) {
  const [requested, setValues] = useState(() => (again ? againValues(again) : freshValues(template, balance)))
  const waitingFor = template.formDeferred ? template.id : null
  const [pendingTemplate, setPendingTemplate] = useState(waitingFor)
  if (pendingTemplate !== waitingFor) {
    setPendingTemplate(waitingFor)
    // Uploads and size choices can already be in progress. Initialise only the newly arrived fields.
    if (pendingTemplate === template.id && !again) setValues((current) => ({ ...current, copy: copyExamples(template.copyFields) }))
  }
  const options = templateOptions(template)
  const values = {
    ...requested,
    resolution: closestResolution(requested.resolution, options) ?? requested.resolution,
    aspect: selectedAspect(requested.aspect, options),
  }
  const change = (next: Partial<FormValues>) => setValues((current) => ({ ...current, ...next }))
  return { options, values, change }
}

// A fresh form starts where it always has (DESIGN §4.3 3b, unchanged by 2042): 2K when paid
// credits cover it, else 1K when free credits do. The default tier moves revenue, so it changes
// only by its own decision.
function freshValues(template: CatalogueTemplate, balance: Balance): FormValues {
  const resolution = defaultTier(balance, template.creditsCost, templateOptions(template).resolutions) ?? DEFAULTS.resolution
  return { ...DEFAULTS, resolution, copy: copyExamples(template.copyFields) }
}

// Make again keeps the work's settings; Remove watermark (paid credits only) cannot run at 1K,
// which free credits alone pay, so it moves up to 2K.
const againValues = (again: AgainStart): FormValues =>
  again.paidOnly === true && again.values.resolution === '1k' ? { ...again.values, resolution: '2k' } : again.values

const draftBatchMax = (template: CatalogueTemplate, batchMax: number, single: boolean) =>
  template.photoInput === 'none' ? 0 : single ? 1 : batchMax

function draftPhotoStatus(template: CatalogueTemplate, photos: PhotoBatch, again: AgainStart | null) {
  if (allowsNoPhoto(template) && photos.photos.length === 0 && !again?.missing) return 'ready'
  return photos.summary.photo
}

// A slot template (§5.1e) takes its images by slot, one job at a time; the photo list stays empty.
function useDraftPhotos(template: CatalogueTemplate, batchMax: number, single: boolean, again: AgainStart | null, local: boolean) {
  const slotted = isSlotTemplate(template)
  const kept = again ? { photos: again.photos, madeAt: again.madeAt } : undefined
  const photos = usePhotoBatch(slotted ? 0 : draftBatchMax(template, batchMax, single), slotted ? undefined : kept, local)
  const slots = useSlotPhotos(slotsOfTemplate(template), slotted ? kept : undefined)
  return { photos, slots, slotted }
}

// Once, on mount: the photo picked before the form opened. A template that takes no photo (or
// takes them by slot) has no room for it and leaves it out.
function useInitialFile(file: File | null | undefined, photos: PhotoBatch) {
  const added = useRef(false)
  const { add, batchMax } = photos
  useEffect(() => {
    if (added.current || !file || batchMax < 1) return
    added.current = true
    add([file])
  }, [file, add, batchMax])
}

// The action bar's photo state and count: a slot template is always one job.
function photoCta(template: CatalogueTemplate, photos: PhotoBatch, slots: SlotPhotos, again: AgainStart | null) {
  if (isSlotTemplate(template)) return { photo: slots.status, count: 1 }
  return { photo: draftPhotoStatus(template, photos, again), count: photos.summary.planned }
}

const slotInputs = (template: CatalogueTemplate, values: FormValues, slots: SlotPhotos): StartInput[] => {
  const input = slotStartInput(template, values, slots.uploads)
  return input ? [input] : []
}

// Make again from the user's own work records where it came from (ARCHITECTURE §16.2c); 一键复用
// from someone else's public work (from: 'gallery') does not.
export function withAgainOf(inputs: StartInput[], again: AgainStart | null): StartInput[] {
  if (!again || again.from === 'gallery') return inputs
  return inputs.map((input) => ({ ...input, body: { ...input.body, again_of: again.jobId } }))
}

export type WorkspaceDraft = ReturnType<typeof useWorkspaceDraft>

// Make again opens on the form even when this workspace was last showing a result or a batch.
function useAgainOpensForm(templateId: string, jobId: string | undefined) {
  useEffect(() => {
    if (jobId) setWorkspaceJobs(templateId, [])
  }, [templateId, jobId])
}

// Running photos for the concurrency check: the server's list at render plus this tab's own.
// A job this tab saw settle may still be in the server's (older) list, so it is taken out.
function useRunningCount(serverIds: string[]): number {
  const ids = new Set(serverIds)
  for (const job of useJobs()) {
    if (job.status === 'running') ids.add(job.id)
    else ids.delete(job.id)
  }
  return ids.size
}
