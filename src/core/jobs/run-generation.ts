import 'server-only'

import { randomUUID } from 'node:crypto'

import type { ServerTrack } from '../analytics'
import { assertBatchAllowed } from './batch/limits'
import { assertBatchProof, batchInputs } from './batch/proof'
import { isBatchCell, POOL_RULE_2051, POOL_RULE_2051_OLD_PAGE, withBatchCellPool } from './batch/cell-pool'
import { AppError } from '../errors'
import { screenIdentityText, type IdentityJudge } from '../identity-guard'
import { isOwnInputKey, loadInputImage, outputKeyFor, writeInputPreview } from '../storage'
import {
  DEFAULT_RESOLUTION,
  FOOD_SWITCHES_OFF,
  foodSwitchedOff,
  loadGenerationTemplate,
  allowedWebAspects,
  assertPricedTier,
  assertTemplateQuote,
  hasSlots,
  publicCopyKeys,
  toStoredSlots,
  validateGenerationInputs,
  type FoodSwitches,
  type GenerationInputs,
  type Resolution,
  type TemplateSurface,
  type Template,
} from '../templates'
import { routeFallbackReason, withFallbackNotice } from './fallback-notice'
import { settleTracked } from './generation-analytics'
import { screenCost, templateCall, typedWords } from './generation-call'
import { foodPlanOf, foodStep, type FoodDeps } from './food-flow'
import type { GenerationRequest } from './generation-request'
import { findOwnJob } from './job-lookup'
import type { Job, JobSource } from './job-schema'
import { toJobView, type JobView } from './job-view'
import { accountLimits } from './account-limits'
import { assertWithinRateLimit } from './rate-limit'
import { acquireSlot, releaseSlot, slotKind } from './generation-lane'
import { settleGeneration, type SettleDeps } from './settle-generation'
import { backgroundInput } from './job-background'
import { recordJobClientIp } from './job-download'
import type { TemplateProvider } from './provider'
import { arkRecoveryConfigured } from './recovery-hold'
import { reserveJob } from './settlement'
import { callRpc } from '../billing/rpc'
import { logger } from '../logger'
import { z } from 'zod'
import { posterPart, posterQrFinisher, redrawSlots } from './poster-generation'

// `track` is injectable so tests can assert the `generate` event without PostHog.
// `identityJudge`: the text-only decision call of ARCHITECTURE §5.1a; null or absent means the
// user's words go through unscreened (fail open).
export type GenerationDeps = Omit<SettleDeps, 'provider'> & {
  provider: TemplateProvider
  now?: () => Date
  track?: ServerTrack
  identityJudge?: IdentityJudge | null
  identityJudgeTimeoutMs?: number
  // The invite-only gate of poster templates (ARCHITECTURE §5.3); tests pass their own reads.
  allowPoster?: (userId: string) => Promise<void>
  // A finished poster's text check (§5.3 自动核对), scheduled after the response by the route.
  afterPoster?: (job: Job) => void
  // A food template's toggle flows (§5.1c): the dish reader and the vessel library.
  food?: FoodDeps | null
  // The site-wide switches for 优化摆盘 and 优化器皿 (system_settings food_plating_enabled,
  // food_tableware_enabled). Absent: both are rendered off whatever the request says, so no dish
  // reading and no vessel; one off: that toggle alone is rendered off.
  foodSwitches?: () => Promise<FoodSwitches>
}

const SURFACE: Record<JobSource, TemplateSurface> = { web: 'web', graylum: 'partner' }


// A slot template offers no "as shot" size: its images are a logo and the like, not a photo to
// follow (§5.1e).
export function requestAspects(req: Pick<GenerationRequest, 'source' | 'resolution'>, template: Pick<Template, 'imageOptions' | 'fields'>) {
  if (req.source !== 'web') return undefined
  const aspects = allowedWebAspects(template.imageOptions, req.resolution ?? DEFAULT_RESOLUTION)
  return hasSlots(template.fields) ? aspects.filter((aspect) => aspect !== 'original') : aspects
}

// A slot template is one job at a time (总控 2026-11-12): its images each have their own role,
// so there is no "same settings × several photos" to batch.
function assertSingleRun(req: GenerationRequest, template: Template) {
  if (!hasSlots(template.fields)) return
  // Web only (§14.6): the save refuses a partner-visible slot template; this is the backstop.
  if (req.source !== 'web') throw new AppError('TEMPLATE_UNAVAILABLE', 'Template not available')
  if (req.batchId || req.batchCell || (req.batchSize ?? 1) > 1 || (req.batchTemplates ?? 1) > 1) {
    throw new AppError('INVALID_INPUT', 'This template makes one image at a time')
  }
}

// The job's uploads: the one photo, or the filled slots in send order followed by the ones code
// pastes (a poster's QR code). The same order is stored (input_slots) and kept (T40), so kept copy
// n is still the n-th stored slot.
const allSlots = (inputs: GenerationInputs) => [...(inputs.slots ?? []), ...(inputs.pasted ?? [])]
const uploadKeys = (req: GenerationRequest, inputs: GenerationInputs): string[] =>
  inputs.slots ? allSlots(inputs).map((slot) => slot.upload) : req.inputKey ? [req.inputKey] : []
// Only these reach the model.
const sentCount = (keys: string[], inputs: GenerationInputs) => keys.length - (inputs.pasted?.length ?? 0)

// The first redraw of a poster whose text check failed is free (Owner 2026-11-13): once it has
// succeeded, grant_poster_free_redraw (1347) gives back what it reserved, at most once per poster.
// A failed grant only means the redraw stays paid; it never fails the finished work.
async function grantFreeRedraw(deps: GenerationDeps, job: Job): Promise<void> {
  try {
    await callRpc(deps.db, 'grant_poster_free_redraw', { p_job_id: job.id }, z.boolean())
  } catch (error) {
    logger.error('poster.free_redraw.failed', { jobId: job.id, error })
  }
}

// After a poster job succeeds: a free redraw's refund (on this request, so the balance the user
// sees next is right), then its text check, scheduled after the response.
async function finishPoster(deps: GenerationDeps, poster: Prepared['poster'], job: Job) {
  if (!poster || job.status !== 'succeeded') return
  if (poster.redraw_of) await grantFreeRedraw(deps, job)
  deps.afterPoster?.(job)
}

// 优化摆盘 or 优化器皿 while its own site-wide switch is off (2009) is rendered off; the dish name
// only their flows read is left out of the inputs once both are off. No switches read: both off.
async function switchedOff(deps: GenerationDeps): Promise<{ forceOff: readonly string[]; dropCopy: readonly string[] }> {
  return foodSwitchedOff((await deps.foodSwitches?.()) ?? FOOD_SWITCHES_OFF)
}

// Everything that can be rejected without touching credits: template, fields, key

// ownership, tier limits (batch size, rate limit), then the user's words (ARCHITECTURE §5.1a:
// no face swap) alongside the stored upload itself (HEAD + bytes; bad ones are deleted).
async function prepare(deps: GenerationDeps, req: GenerationRequest) {
  const limits = await accountLimits(deps.db, req.userId)
  assertBatchAllowed(limits, req.batchSize, req.batchTemplates)
  assertBatchProof(req)
  const tier = req.resolution ?? DEFAULT_RESOLUTION
  const { template, prompt } = await loadGenerationTemplate(deps.db, req.templateId, SURFACE[req.source], tier)
  assertPricedTier(template.unpricedResolutions, tier)
  assertTemplateQuote(req.expectedCredits, template.creditsCost[tier])
  assertSingleRun(req, template)
  // A poster redraw brings back the source poster's kept prize photo (ARCHITECTURE §5.3).
  const inputSlots = req.inputSlots ?? (await redrawSlots(deps, req, template))
  const validated = validateGenerationInputs(template.fields, {
    copy: req.copy,
    aspectRatio: req.aspectRatio,
    note: req.note,
    // Partner v1 takes no toggles: every one stays at its default, off (T89).
    ...(req.source === 'web' ? { toggles: req.toggles, togglesConfirmed: req.togglesConfirmed } : {}),
    imageCount: req.inputKey ? 1 : 0,
    ...(inputSlots ? { slots: inputSlots } : {}),
    aspects: requestAspects(req, template),
    ...(await switchedOff(deps)),
  })
  const { inputs, poster, qr } = withPoster(validated, await posterPart(deps, req, template, validated))
  const keys = uploadKeys(req, inputs)
  // Never touch (or delete) an object outside the caller's own inputs/ prefix.
  if (keys.some((key) => !isOwnInputKey(req.userId, key))) throw new AppError('INVALID_INPUT', 'Unknown upload')
  await assertWithinRateLimit(deps.db, req.userId, deps.now?.() ?? new Date(), limits, {
    jobId: req.jobId,
    idempotencyKey: req.idempotencyKey,
  })
  // In parallel: the decision call usually finishes while the upload is still being read.
  const [screen, images, finishOutput] = await Promise.all([
    screenWords(deps, req, inputs),
    Promise.all(keys.slice(0, sentCount(keys, inputs)).map((key) => loadInputImage(deps.store, key))),
    qr ? posterQrFinisher(deps, qr) : undefined,
  ])
  return { template, prompt, inputs, images, keys, screen, poster, finishOutput }
}

function withPoster(inputs: GenerationInputs, poster: Awaited<ReturnType<typeof posterPart>>) {
  return poster ? { inputs: { ...inputs, posterText: poster.text }, poster: poster.record, qr: poster.qr } : { inputs, poster: null, qr: null }
}

// Every word the user typed that reaches the image model: the template's text fields and the
// note (the partner's freeform prompt is its `prompt` text field). Templates' own prompts never.
function screenWords(deps: GenerationDeps, req: GenerationRequest, inputs: GenerationInputs) {
  return screenIdentityText(deps, {
    userId: req.userId,
    entry: req.source === 'graylum' ? 'partner' : 'workspace',
    texts: typedWords(inputs),
    locale: req.locale,
  })
}

type Prepared = Awaited<ReturnType<typeof prepare>>

// The toggles the user chose (T89) and, for each confirmed one, the server's time: evidence that a
// customer complaint followed an option the user turned on themselves. Nothing for a template
// without toggles, so those jobs look as before.
export function toggleInputs(inputs: GenerationInputs, now: Date) {
  if (Object.keys(inputs.toggles).length === 0) return {}
  const at = now.toISOString()
  const confirmedAt = Object.fromEntries(inputs.confirmed.map((key) => [key, at]))
  return { toggles: inputs.toggles, ...(inputs.confirmed.length > 0 ? { toggles_confirmed_at: confirmedAt } : {}) }
}

// User content only; the wrapped prompt stays in template_prompts (ARCHITECTURE §4).
// reserve_credits charges templates.credits_cost[resolution] from this very object.
function jobInputs(req: GenerationRequest, prepared: Prepared, resolution: Resolution, attemptId: string, now: Date) {
  const { inputs, prompt, template } = prepared
  // A field left out of the inputs (the dish name while the switch is off) is not public either.
  const shown = publicCopyKeys(template.fields.copy).filter((key) => Object.hasOwn(inputs.copy, key))
  return {
    copy: inputs.copy,
    // Which fields were public at this moment (§5.1d); none for most templates, so their jobs look as before.
    ...(shown.length > 0 ? { copy_public: shown } : {}),
    aspect_ratio: inputs.aspectRatio,
    resolution,
    ...(inputs.note ? { note: inputs.note } : {}),
    ...toggleInputs(inputs, now),
    input_key: inputs.slots ? null : req.inputKey ?? null,
    // [{ key, upload }] in send order (an array: jsonb would re-sort object keys); Make again puts
    // kept copy n back in the n-th slot (§5.1e).
    ...(inputs.slots ? { input_slots: toStoredSlots(allSlots(inputs)) } : {}),
    prompt_version: prompt.version,
    attempt_id: attemptId,
    ...batchInputs(req),
    ...(prepared.poster ? { poster: prepared.poster } : {}),
    // Moved into generation_jobs.again_of by the insert trigger, or dropped (1513).
    ...(req.againOf ? { again_of: req.againOf } : {}),
    ...choiceInput(req),
  }
}

// The pool the user chose (ARCHITECTURE §6.1, 2042): web jobs only, batch cells included (a batch
// sends one choice for every cell, set to 'paid' when missing, batch/cell-pool.ts; reserve_batch_cell
// refuses a cell from another pool).
export function choiceInput(req: Pick<GenerationRequest, 'poolChoice' | 'source' | 'batchId' | 'batchSize' | 'poolFromOldPage'>) {
  const choice = req.poolChoice && req.source === 'web' ? { pool_choice: req.poolChoice } : {}
  // Opts this batch cell into 2051's rule inside reserve_batch_cell (pages from before it never send it).
  if (!isBatchCell(req)) return choice
  return { ...choice, pool_rule: req.poolFromOldPage ? POOL_RULE_2051_OLD_PAGE : POOL_RULE_2051 }
}

// What reserve_credits takes straight from the request.
function reserveFields(req: GenerationRequest) {
  return {
    userId: req.userId,
    source: req.source,
    idempotencyKey: req.idempotencyKey ?? null,
    visibility: req.visibility ?? null,
  }
}

// ARCHITECTURE §8 「原图小图」 (T32), only once the result is confirmed: a failed job has no photo
// page. Edits (T30) settle elsewhere and get none; their source is the work they edited. A slot
// template's work has none either: a logo and prize photos are no "before" (§5.1e). (The
// uploads themselves are copied next to the result during settle, T40.)
// A job held for recovery (still running) gets it from the recovery cron, if it is recovered.
export async function keepInputPreview(deps: Pick<GenerationDeps, 'store'>, job: Job, { images, inputs }: Pick<Prepared, 'images' | 'inputs'>) {
  const [image] = images
  if (image && !inputs.slots && job.status === 'succeeded') await writeInputPreview(deps.store, { userId: job.userId, jobId: job.id, bytes: image.bytes })
}

// The upload keepInputPreview uses (images[0] is loaded from keys[0]), for a held job.
export const previewKeyOf = ({ images, inputs, keys }: Pick<Prepared, 'images' | 'inputs' | 'keys'>) =>
  images.length > 0 && !inputs.slots ? keys[0] : undefined

// Synchronous generation (ARCHITECTURE §4) shared by the web route and, later, the partner
// route. Returns the settled job; failures after reservation throw GenerationFailure with
// the credits already refunded. The response never carries image bytes.
function expectedPrice(req: GenerationRequest, template: Template, resolution: Resolution) {
  return req.expectedCredits ?? (req.source === 'graylum' ? template.creditsCost[resolution] : null)
}

export async function runGeneration(deps: GenerationDeps, sent: GenerationRequest): Promise<JobView> {
  if (sent.jobId) {
    const existing = await findOwnJob(deps.db, sent.userId, sent.jobId)
    if (existing) return toJobView(existing)
  }
  // A batch cell's pool (2051): checked here, before anything is reserved.
  const req = await withBatchCellPool(deps.db, sent)
  const prepared = await prepare(deps, req)
  const { template, prompt, inputs, images } = prepared

  const jobId = req.jobId ?? randomUUID()
  const resolution = req.resolution ?? DEFAULT_RESOLUTION
  const attemptId = randomUUID()
  const food = foodPlanOf(prompt.modelParams, inputs.toggles)
  const { job, call, provider } = await withFallbackNotice(template.id, async (selected) => {
    const route = await templateCall(deps, { template, prompt }, inputs, images, {
      resolution, providerId: req.source === 'web' ? prompt.providerId : null, food,
      onRoute: actual => selected(routeFallbackReason(actual, prompt.providerId, req.source)),
    })
    const reason = routeFallbackReason(route.provider, prompt.providerId, req.source)
    // The route's lane slot, before any credit is held (queue-fairness Q3): a full lane is
    // RATE_LIMITED with nothing reserved. Given back in finally below, or on a failed reserve.
    await acquireSlot(deps.db, { attemptId, providerId: route.provider.id, userId: req.userId, kind: slotKind(req.batchSize) })
    try {
      const job = await reserveJob(deps.db, {
        ...reserveFields(req), jobId, module: template.module, templateId: template.id, provider: route.provider.id,
        expectedCredits: expectedPrice(req, template, resolution),
        inputs: { ...jobInputs(req, prepared, resolution, attemptId, deps.now?.() ?? new Date()),
          quality: route.call.quality, ...backgroundInput(route.call.params, route.provider), style_ref_keys: route.styleRefKeys, ...(reason ? { fallback_route: true } : {}) },
      })
      return { job, ...route }
    } catch (error) {
      await releaseSlot(deps.db, attemptId)
      throw error
    }
  })
  try {
    return await settleOwnJob(deps, req, prepared, { job, call, provider, attemptId, food })
  } finally {
    await releaseSlot(deps.db, attemptId)
  }
}

type Started = { job: Job; call: Awaited<ReturnType<typeof templateCall>>['call']; provider: Awaited<ReturnType<typeof templateCall>>['provider']; attemptId: string; food: ReturnType<typeof foodPlanOf> }

async function settleOwnJob(deps: GenerationDeps, req: GenerationRequest, prepared: Prepared, { job, call, provider, attemptId, food }: Started): Promise<JobView> {
  const { template, inputs, images } = prepared
  if (job.inputs.attempt_id !== attemptId) return toJobView(job)
  // Dispute evidence (T82): the IP that started this paid or free work.
  await recordJobClientIp(deps.db, { userId: req.userId, jobId: job.id, ip: req.clientIp })

  // The food flow reads the dish only now, with the credits held (§5.1c).
  const settle = async () => {
    const step = await foodStep(deps, food, { call, photos: images, inputs, decision: screenCost(deps.identityJudge, prepared.screen) }, { templateId: template.id, runId: job.id }, provider)
    return settleGeneration({ ...deps, provider }, job, step.call, outputKeyFor(req.userId, job.id), {
      inputKeys: prepared.keys, decision: step.decision, finishOutput: prepared.finishOutput,
      // Web jobs only (the partner API answers a fresh request finished, never 'running'); posters
      // finish in code after the image (QR code, free redraw), so they are never held either.
      recoverable: req.source === 'web' && !prepared.poster && arkRecoveryConfigured(),
      previewKey: previewKeyOf(prepared),
    })
  }
  const settled = await settleTracked(job, template.category, settle, {
    track: deps.track,
    batchSize: req.batchSize ?? 1,
    locale: req.locale,
  })
  await keepInputPreview(deps, settled, prepared)
  await finishPoster(deps, prepared.poster, settled)
  return toJobView(settled)
}
