import 'server-only'

import { randomBytes } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'

import { noteGenerationFailure, noteSaleFloorCheck } from '../alerts'
import { captureError } from '../analytics'
import { schedule } from '../alerts/schedule'
import { logger } from '../logger'
import { scheduleScreen } from '../moderation'
import { keepJobInputs, opaquePng, writeWorkCopies, type ObjectStore } from '../storage'
import { classifyFailure, GenerationFailure, type FailureStage } from './generation-failure'
import { keepsAlpha } from './job-background'
import { estimatedRouterCost, jobCostUsd } from './job-cost'
import { copyKindFor } from '../storage/rules'
import type { Job } from './job-schema'
import { ProviderError, type GenerationProvider, type ProviderInput, type ProviderOutput, type ProviderPrices, type ProviderUsage } from './provider'
import { attemptFromError, reasonCode, toStored, type ProviderAttempt, type StoredAttempt } from './provider-attempt'
import { heldUntil, holdJob, recoverableCalls, type RecoveryNote } from './recovery-hold'
import { confirmJob, refundJob, type JobCost } from './settlement'
import { totalUsage } from './usage-total'

// Vercel stops the function at maxDuration (300s). The provider gets less than that so a
// timeout still leaves time to refund; a killed function would strand the reservation.
export const PROVIDER_TIMEOUT_MS = 240_000

// Failures that stay out of the failure-rate alert: a declined photo or text is the user's input,
// and a provider still at its per-minute limit is load, not an outage (the photo is queued again).
const QUIET_FAILURES = new Set(['CONTENT_REJECTED', 'PROVIDER_RATE_LIMITED'])

// A provider 429 (rate_limited) is retried inside the same deadline after these waits: a
// per-minute limit usually clears within seconds, and a 429 is not billed.
export const RATE_LIMIT_RETRY_WAITS_MS = [5_000, 10_000] as const

const abortableWait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) return reject(new ProviderError('timeout', 'aborted while waiting to retry'))
  const timer = setTimeout(resolve, ms)
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    reject(new ProviderError('timeout', 'aborted while waiting to retry'))
  }, { once: true })
})

// One more try after a passing fault (ProviderError.transient: an answer cut off on its way back,
// a gateway or vendor 5xx, a dropped connection), only while this much of the deadline is left: a
// Seedream 2K image takes 60–150 s, so a try that cannot finish would only add cost. Never for a
// refusal or a 4xx. The user is charged once (the reservation) and refunded once (settlement's
// single fail call) whatever the number of tries (seedream-failures 2026-12-09).
export const TRANSIENT_RETRY = { tries: 1, minLeftMs: 100_000, jitterMs: [1_000, 3_000] } as const

type RetryPlan = { rateLimitWaits: readonly number[]; transientTries: number; minLeftMs: number; jitter: () => number; deadlineAt: number }

// Each try's usage: a billed try that failed and was retried is kept so the job's cost counts it.
type Receipts = { current: ProviderUsage | null; earlier: ProviderUsage[] }

function retryReason(error: unknown, plan: RetryPlan, used: { rate: number; transient: number }): 'rate' | 'transient' | null {
  if (!(error instanceof ProviderError)) return null
  if (error.kind === 'rate_limited' && used.rate < plan.rateLimitWaits.length) return 'rate'
  if (error.transient && used.transient < plan.transientTries && plan.deadlineAt - Date.now() >= plan.minLeftMs) return 'transient'
  return null
}

async function generateRetrying(provider: GenerationProvider, input: ProviderInput, plan: RetryPlan, receipts: Receipts): Promise<ProviderOutput> {
  const used = { rate: 0, transient: 0 }
  for (;;) {
    receipts.current = null
    try {
      return await provider.generate(input)
    } catch (error) {
      const retry = retryReason(error, plan, used)
      if (!retry) throw error
      const spent = (error as ProviderError).usage ?? receipts.current
      if (spent) receipts.earlier.push(spent)
      const wait = retry === 'rate' ? plan.rateLimitWaits[used.rate]! : plan.jitter()
      used[retry]++
      logger.warn(retry === 'rate' ? 'generation.provider.rate_limited' : 'generation.provider.retry', {
        provider: provider.id, attempt: used.rate + used.transient, ...(retry === 'transient' ? { error } : {}),
      })
      await abortableWait(wait, input.signal)
    }
  }
}

export type SettleDeps = {
  db: SupabaseClient
  store: ObjectStore
  provider: GenerationProvider
  providerTimeoutMs?: number
  // Tests pass [] or short waits; default RATE_LIMIT_RETRY_WAITS_MS.
  rateLimitRetryWaitsMs?: readonly number[]
  // Tests override the transient retry; default TRANSIENT_RETRY.
  transientRetry?: { tries: number; minLeftMs: number; jitterMs: readonly [number, number] }
}

// Races the call against a timer as well as aborting it, so an adapter that ignores the
// signal still cannot hold the request past the deadline.
async function withDeadline<T>(run: (signal: AbortSignal) => Promise<T>, ms: number, controller = new AbortController()): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new ProviderError('timeout', `provider exceeded ${ms}ms`))
    }, ms)
  })
  try {
    return await Promise.race([run(controller.signal), deadline])
  } finally {
    clearTimeout(timer)
  }
}

async function refundSafely(db: SupabaseClient, jobId: string, errorCode: string, cost: JobCost): Promise<boolean> {
  try {
    await refundJob(db, { jobId, errorCode, ...cost })
    return true
  } catch (error) {
    // Leaves the job 'running' with credits held; v1 has no sweeper, so this must be loud.
    logger.error('refund failed; credits still reserved', { jobId, errorCode, error })
    captureError(error, { alert: 'credit_refund_failed', level: 'fatal', fields: { jobId, errorCode } })
    return false
  }
}

// A step billed before the image call: the photo-edit decision (T30). Its tokens join the job's
// usage and are priced at that step's own provider (jobCostUsd's third argument).
export type DecisionCost = {
  usage: Required<Pick<ProviderUsage, 'decision_input_tokens' | 'decision_output_tokens'>>
  prices: ProviderPrices | null
}

// Usage and cost go into the same confirm / refund call that settles the job (T33). With a
// decision step but no image usage the tokens are still recorded; the cost is then null.
function costOf(provider: GenerationProvider, usage: ProviderUsage | null, decision?: DecisionCost): JobCost {
  // Keep a token estimate outside cost_usd: budgets and actual-charge statistics have different meanings.
  if (usage?.cost === null && !usage.is_byok) {
    const estimate = estimatedRouterCost(usage, provider.prices)
    if (estimate !== null && estimate > 0) usage = { ...usage, estimated_cost_usd: estimate }
  }
  const all = decision ? { ...usage, ...decision.usage } : usage
  return { usage: all, costUsd: jobCostUsd(all, provider.prices, decision?.prices) }
}

// The output written, and alongside it the job's uploads copied next to it (T40, §8.3「输入图随
// 作品保留」) and the small copies lists show (§8.3「作品小图」: the list copy and Photos' tile), marked like the work itself. Neither
// extra ever throws: a failed copy is just not kept, a missing small copy is made on first view.
export async function storeOutput(store: ObjectStore, job: Job, output: { key: string; bytes: Uint8Array; contentType: string }, inputKeys: readonly string[]) {
  const owner = { userId: job.userId, jobId: job.id }
  const [, kept] = await Promise.all([
    store.put(output.key, output.bytes, output.contentType),
    keepJobInputs(store, owner, inputKeys),
    writeWorkCopies(store, { ...owner, bytes: output.bytes, mark: copyKindFor(job) }),
  ])
  return kept
}

// decision: the photo-edit step's cost (T30). inputKeys: the job's own uploads, kept with it (T40).
// finishOutput: what code does to the image before it is stored (a poster's QR code pasted on,
// §5.3), returning PNG; when it throws, the job fails and is refunded like any store failure.
// recoverable: the job may be held for Ark log recovery instead of refunded at once (recovery-hold.ts);
// set by a user's generation only, when the recovery cron is configured.
export type SettleExtras = {
  decision?: DecisionCost; inputKeys?: string[]; finishOutput?: (bytes: Uint8Array) => Promise<Uint8Array>; recoverable?: boolean
  // The upload a held job's 原图小图 is made from once it is recovered (run-generation's choice).
  previewKey?: string
}

// Who pays and where the result goes: a user's job (credits, generation_jobs, outputs/) or an
// admin test run (nobody, admin_test_runs, admin-tests/; T85). The provider call, its deadline,
// the failure codes and the cost are the same for both (settleProviderCall).
export type SettleLedger<T> = {
  // For logs and alerts only.
  id: string
  source: string
  // Writes the result; what it returns is handed to confirm.
  store(output: ProviderOutput): Promise<string[]>
  confirm(stored: string[], cost: JobCost): Promise<T>
  // Records the failure; whether the charge (if any) came back.
  fail(jobCode: string, cost: JobCost): Promise<boolean>
  // false: an admin test run, which stays out of Sentry's failure alert and the Owner's
  // failure-rate check (ARCHITECTURE §10.b 「隔离」).
  alerts: boolean
  // Keeps each provider attempt with the result (generation_jobs.provider_attempts). Best effort:
  // it never throws, and the job is already settled when it runs.
  noteAttempts?(attempts: StoredAttempt[]): Promise<void>
  // Defers the refund of a provider failure that Ark may have billed (seedream recovery D): the
  // still-running job, or null when it cannot be held (then fail runs as always).
  hold?(jobCode: string, attempts: StoredAttempt[], cost: JobCost): Promise<T | null>
}

// What the job asked of the provider, for the failure log: counts and sizes, never bytes or text.
function callShape(call: Omit<ProviderInput, 'signal'>) {
  return {
    inputImages: call.images.length,
    inputBytes: call.images.map((image) => image.bytes.byteLength),
    resolution: call.resolution,
    aspectRatio: call.aspectRatio,
  }
}

// The attempts of one provider call, numbered across adapter and settlement retries.
function attemptLog() {
  const list: ProviderAttempt[] = []
  const startedAt = Date.now()
  return {
    startedAt,
    note(attempt: ProviderAttempt) {
      attempt.n = list.length + 1
      list.push(attempt)
    },
    stored: () => toStored(list),
    // After a provider failure: the attempts, with one built from the error when the adapter
    // reported none.
    failed(error: unknown, timedOut: boolean) {
      const last = list.at(-1)
      // None reported, or the deadline hit between tries (waiting out a 429): the last record says
      // why the job ended.
      if (!last || (timedOut && last.reason && !last.reason.startsWith('deadline'))) {
        list.push({ ...attemptFromError(error instanceof ProviderError ? error.kind : null, timedOut, startedAt), n: list.length + 1 })
      }
      return toStored(list)
    },
  }
}

// After the response (after()): the attempts are a log-style side write, so the user never waits
// for them and the job's settlement stays one round trip (control review of #1104). Never throws.
function noteAttemptsLater<T>(ledger: SettleLedger<T>, attempts: StoredAttempt[]) {
  if (!ledger.noteAttempts || attempts.length === 0) return
  const note = ledger.noteAttempts
  schedule(async () => {
    try {
      await note(attempts)
    } catch (error) {
      logger.warn('provider attempts not recorded', { jobId: ledger.id, error })
    }
  })
}

async function verifiedUsage(provider: GenerationProvider, usage: ProviderUsage | null) {
  if (!usage || !provider.completeUsage) return usage
  try { return await provider.completeUsage(usage) } catch { return usage }
}

// Before any ledger writes it, so a user's job, an admin test run and a prompt-lab cell alike store
// an opaque image unless the template asked for a cut-out (keepsAlpha).
async function storable(output: ProviderOutput, params: Record<string, unknown>): Promise<ProviderOutput> {
  return keepsAlpha(params) ? output : { ...output, bytes: await opaquePng(output.bytes) }
}


// Steps 2–3 of ARCHITECTURE §4 for a freshly started job: provider → write output → confirm.
// Any failure, timeout included, is settled through the ledger before the error reaches the
// client. A failure after the provider answered still records what it reported using.
export async function settleProviderCall<T>(
  deps: SettleDeps,
  ledger: SettleLedger<T>,
  call: Omit<ProviderInput, 'signal'>,
  decision?: DecisionCost,
): Promise<T> {
  let stage: FailureStage = 'provider'
  let usage: ProviderUsage | null = null
  const log = attemptLog()
  const controller = new AbortController()
  const timeoutMs = deps.providerTimeoutMs ?? PROVIDER_TIMEOUT_MS
  const receipts: Receipts = { current: null, earlier: [] }
  const plan = retryPlan(deps, log.startedAt + timeoutMs)
  // sv-<12 random hex>, once per settlement and shared by its tries (control, review of #1109):
  // nothing a client sends (a job id) can steer which of Ark's logged calls a job later claims.
  const clientRequestId = `sv-${randomBytes(6).toString('hex')}`
  // The Vercel log line carries the region; this says what was asked and of whom.
  const context = { provider: deps.provider.id, timeoutMs, ...callShape(call) }
  try {
    const output = await withDeadline(
      (signal) => generateRetrying(deps.provider, { ...call, clientRequestId, signal, noteUsage: (receipt) => { receipts.current = receipt }, noteAttempt: log.note }, plan, receipts),
      timeoutMs,
      controller,
    )
    usage = totalUsage(receipts.earlier, await verifiedUsage(deps.provider, output.usage ?? null))
    const tried = log.stored()
    // Where the time went on a success (headers = the vendor generating, body = the transfer back).
    if (tried.length) logger.info('generation provider attempts', { jobId: ledger.id, ...context, attempts: tried })
    stage = 'store_output'
    const stored = await ledger.store(await storable(output, call.params))
    stage = 'confirm'
    const settled = await ledger.confirm(stored, costOf(deps.provider, usage, decision))
    noteAttemptsLater(ledger, tried)
    return settled
  } catch (error) {
    if (stage === 'provider') {
      const last = await verifiedUsage(deps.provider, error instanceof ProviderError ? error.usage ?? receipts.current : receipts.current)
      usage = totalUsage(receipts.earlier, last)
    }
    // Also after the provider answered (store_output / confirm): the image was made and then lost,
    // which is exactly what the attempts are for.
    const tried = stage === 'provider' ? log.failed(error, controller.signal.aborted) : log.stored()
    const failed = { deps, ledger, stage, error, cost: costOf(deps.provider, usage, decision), tried, context: { ...context, elapsedMs: Date.now() - log.startedAt } }
    const held = await holdForRecovery(failed)
    if (held !== null) return held
    throw await settleFailure(failed)
  }
}

function retryPlan(deps: SettleDeps, deadlineAt: number): RetryPlan {
  const transient = deps.transientRetry ?? TRANSIENT_RETRY
  const [low, high] = transient.jitterMs
  return {
    rateLimitWaits: deps.rateLimitRetryWaitsMs ?? RATE_LIMIT_RETRY_WAITS_MS,
    transientTries: transient.tries,
    minLeftMs: transient.minLeftMs,
    jitter: () => low + Math.random() * (high - low),
    deadlineAt,
  }
}

type FailureArgs<T> = {
  deps: SettleDeps; ledger: SettleLedger<T>; stage: FailureStage; error: unknown; cost: JobCost
  tried: StoredAttempt[]; context: Record<string, unknown>
}

// A provider failure with an attempt Ark may have billed, on a ledger that can wait: held instead of
// refunded. Logged like any failure (the attempts say what broke) but not counted in the failure
// rate until it really fails. Any error holding it means refunding now, as before this existed.
async function holdForRecovery<T>({ ledger, stage, error, cost, tried, context }: FailureArgs<T>): Promise<T | null> {
  if (stage !== 'provider' || !ledger.hold || recoverableCalls(ledger.id, tried).length === 0) return null
  const failure = classifyFailure(stage, error)
  try {
    const held = await ledger.hold(failure.jobCode, tried, cost)
    if (held !== null) logger.error('generation held for recovery', { jobId: ledger.id, stage, jobCode: failure.jobCode, ...context, attempts: tried, error })
    return held
  } catch (holdError) {
    logger.error('generation hold failed; refunding now', { jobId: ledger.id, error: holdError })
    return null
  }
}

// Logs, alerts, refunds once and keeps the attempts; returns the error for the client.
async function settleFailure<T>({ ledger, stage, error, cost, tried, context }: FailureArgs<T>): Promise<GenerationFailure> {
  const failure = classifyFailure(stage, error)
  const last = tried.at(-1)
  const reason = last ? reasonCode(last) : null
  // `error` is redacted by the logger and adapters never put prompts in messages. The attempts
  // say where it broke: before the headers (the vendor never answered), in the body (the answer
  // was cut off on the way back), or what the answer was.
  logger.error('generation failed', { jobId: ledger.id, stage, jobCode: failure.jobCode, ...context, reason, attempts: tried, error })
  // A declined photo or text is the user's input, not an outage; it stays out of the
  // failure-rate alert and is still counted in the `generate` event's error_code.
  const alert = ledger.alerts && !QUIET_FAILURES.has(failure.jobCode)
  if (alert) captureError(error, { alert: 'generation_failed', fields: { jobId: ledger.id, stage, jobCode: failure.jobCode, source: ledger.source, reason } })
  const refunded = await ledger.fail(failure.jobCode, cost)
  noteAttemptsLater(ledger, tried)
  // After the refund, so this job counts as failed in the Owner's failure-rate check (T72); the
  // check itself runs after the response (after()), never on this request.
  if (alert) noteGenerationFailure()
  return new GenerationFailure(failure.error, ledger.id, refunded, failure.jobCode)
}

// A user's job: output under outputs/, uploads kept next to it (T40), confirm_job or refund_job.
export function settleGeneration(
  deps: SettleDeps,
  job: Job,
  call: Omit<ProviderInput, 'signal'>,
  outputKey: string,
  { decision, inputKeys = [], finishOutput, recoverable, previewKey }: SettleExtras = {},
): Promise<Job> {
  const ledger: SettleLedger<Job> = {
    id: job.id,
    source: job.source,
    alerts: true,
    store: async (output) => {
      const finished = finishOutput ? { bytes: await finishOutput(output.bytes), contentType: 'image/png' } : output
      return storeOutput(deps.store, job, { key: outputKey, bytes: finished.bytes, contentType: finished.contentType }, inputKeys)
    },
    confirm: (keptInputs, cost) => confirmJob(deps.db, { jobId: job.id, outputKey, keptInputs, ...cost }),
    fail: (errorCode, cost) => refundSafely(deps.db, job.id, errorCode, cost),
    noteAttempts: async (attempts) => {
      const { error } = await deps.db.from('generation_jobs').update({ provider_attempts: attempts }).eq('id', job.id)
        .abortSignal(AbortSignal.timeout(3_000))
      if (error) throw new Error(error.message)
    },
    ...(recoverable && !finishOutput ? { hold: holdFor(deps, job, call, inputKeys, previewKey) } : {}),
  }
  // A finished public work goes to the content screen right after the response (§9 第 5 条).
  return settleProviderCall(deps, ledger, call, decision).then((settled) => {
    // A held job (still running) is screened when the recovery cron confirms it.
    if (settled.status !== 'succeeded') return settled
    scheduleScreen(settled)
    // Its cost may have moved a route's p95 past a template's floor (1295): checked after the
    // response, at most every 10 minutes per instance.
    noteSaleFloorCheck()
    return settled
  })
}

// A user's job held for recovery: the cron finishes it with what settlement had here.
function holdFor(deps: SettleDeps, job: Job, call: Omit<ProviderInput, 'signal'>, inputKeys: readonly string[], previewKey?: string) {
  const photo = call.photoCount === 0 ? undefined : call.images[0]
  const note: Omit<RecoveryNote, 'error_code'> = {
    input_keys: [...inputKeys],
    input_images: call.images.length,
    keep_alpha: keepsAlpha(call.params),
    ...(previewKey ? { preview_key: previewKey } : {}),
    shape: {
      resolution: call.resolution,
      aspect_ratio: call.aspectRatio,
      source: photo?.width && photo.height ? { width: photo.width, height: photo.height } : null,
    },
  }
  return async (errorCode: string, attempts: StoredAttempt[], cost: JobCost): Promise<Job | null> =>
    (await holdJob(deps.db, { jobId: job.id, note: { ...note, error_code: errorCode }, attempts, ...cost }))
      ? { ...job, recoveryUntil: heldUntil(job.createdAt) } : null
}
