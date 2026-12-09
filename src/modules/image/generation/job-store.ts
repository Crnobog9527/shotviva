'use client'

import type { JobView } from '@/core/jobs'
import { addHold } from '@/core/app-update'

import { readJobs, submitJob, type JobBody, type SubmitOutcome } from './job-api'
import { applyError, applyView, type TrackedJob } from './job-model'
import { isActive, markSent, nextToSend, pollIntervalMs, requeue } from './scheduler'
import { loadState, saveState, type WorkspaceViews } from './store-persistence'

// Module-level store, so a generation outlives the page that started it: navigating from the
// workspace to Photos keeps the requests (and this list) alive. Survives a reload through
// sessionStorage; the server row in generation_jobs stays the truth (Photos reads it).
// A batch waits here as 'queued' and goes out at most `limit` at a time (scheduler.ts).
const EMPTY: TrackedJob[] = []
const NO_IDS: readonly string[] = []
// A job the server never saw (404) is given up after this long; its POST died pre-reserve.
const MISSING_GRACE_MS = 30_000
// The POST screens the input before creating a row; an early GET would return a spurious 404.
const pendingPosts = new Set<string>()

let jobs: TrackedJob[] = EMPTY
// The account's concurrency (TIER_LIMITS), handed over by the workspace; persisted with the
// jobs so a reload on another page keeps the same pace.
let limit = 1
// The jobs each workspace (by template id) is showing, so a refresh there lands on the same
// developing view or result instead of an empty form.
let views: WorkspaceViews = {}
// The account these jobs belong to: undefined while this page life only holds its own jobs,
// '' for restored jobs of an unknown account. Set by claimStore from the app layout.
let owner: string | undefined
let restored = false
const listeners = new Set<() => void>()

function set(next: TrackedJob[], nextViews: WorkspaceViews = views) {
  jobs = next
  views = nextViews
  saveState({ limit, jobs, views, owner })
  syncUpdateHold()
  listeners.forEach((listener) => listener())
}

// The new-version banner waits while this tab has photos queued or developing (T90). Held from
// the store itself, so it holds on every page the tab moves to, marketing pages included.
let releaseHold: (() => void) | null = null
function syncUpdateHold() {
  const busy = jobs.some(isActive)
  if (busy && !releaseHold) releaseHold = addHold('generate')
  else if (!busy && releaseHold) {
    releaseHold()
    releaseHold = null
  }
}

function update(id: string, change: (job: TrackedJob) => TrackedJob) {
  set(jobs.map((job) => (job.id === id ? change(job) : job)))
}

export function getJobs(): TrackedJob[] {
  if (!restored && typeof window !== 'undefined') {
    restored = true
    const back = loadState(Date.now())
    if (back.jobs.length) {
      jobs = back.jobs
      limit = back.limit
      views = back.views
      owner = back.owner
      // Jobs that were in flight before the reload are queued again; they are sent once
      // claimStore confirms the same account is signed in.
      queueMicrotask(syncUpdateHold)
    }
  }
  return jobs
}

export const getServerJobs = () => EMPTY

// The account's concurrency the queue goes by (the wait screen's place in line).
export const getQueueLimit = () => limit

// The jobs a template's workspace shows (empty: the form). Stable references, for
// useSyncExternalStore.
export function getWorkspaceJobs(templateId: string): readonly string[] {
  getJobs()
  return views[templateId] ?? NO_IDS
}

export const getServerWorkspaceJobs = () => NO_IDS

export function setWorkspaceJobs(templateId: string, ids: readonly string[]) {
  const rest = Object.fromEntries(Object.entries(views).filter(([key]) => key !== templateId))
  set(getJobs(), ids.length ? { ...rest, [templateId]: [...ids] } : rest)
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export type StartInput = Pick<TrackedJob, 'templateId' | 'templateName' | 'resolution' | 'aspect' | 'credits' | 'inputKey' | 'batchId'> & {
  previewUrl?: string
  body: JobBody
}

function queued(input: StartInput, batchSize: number, queuedAt: number): TrackedJob {
  const id = crypto.randomUUID()
  const body = { ...input.body, batch_size: batchSize }
  return { ...input, id, body, batchSize, queuedAt, startedAt: 0, sentAt: undefined, status: 'queued', fileUrl: null, creditPool: null, failure: null }
}

// Queues one job per photo, in the order given, and starts as many as the limit allows.
// Returns the client-made job ids (the server keys idempotency on them).
export function enqueueJobs(inputs: readonly StartInput[], concurrency: number): string[] {
  limit = Math.max(1, concurrency)
  const now = Date.now()
  // queuedAt + index keeps the batch's own order for the scheduler.
  const added = inputs.map((input, index) => queued(input, inputs.length, now + index))
  set([...added.slice().reverse(), ...getJobs()])
  pump()
  return added.map((job) => job.id)
}

export function startJob(input: StartInput, concurrency: number): string {
  return enqueueJobs([input], concurrency)[0] as string
}

// Retry from a failed row: a new job (new id, charged on its own) with the same photo and
// settings, in the failed one's place.
export function retryJob(id: string, concurrency: number): string | null {
  const failed = getJobs().find((job) => job.id === id)
  if (!failed?.body || failed.status !== 'failed') return null
  limit = Math.max(1, concurrency)
  const next = queued({ ...failed, body: failed.body }, failed.batchSize, Date.now())
  // The workspace showing the failed photo shows its retry in the same place.
  const swapped = Object.fromEntries(Object.entries(views).map(([key, ids]) => [key, ids.map((current) => (current === id ? next.id : current))]))
  set(
    getJobs().map((job) => (job.id === id ? next : job)),
    swapped,
  )
  pump()
  return next.id
}

function applyOutcome(job: TrackedJob, outcome: SubmitOutcome): TrackedJob {
  // Polling may have settled it first; the first answer stands.
  if (job.status !== 'running') return job
  if (outcome.kind === 'view') return applyView(job, outcome.view)
  if (outcome.kind === 'limited') return requeue(job, Date.now(), outcome.retryAfterMs)
  if (outcome.kind === 'error' && outcome.body.code === 'RATE_LIMITED') return requeue(job, Date.now())
  if (outcome.kind === 'error') return applyError(job, outcome.body)
  // 'lost': the server job may well carry on; polling picks it up.
  return job
}

// A job the server created and then refunded because the provider stayed at its per-minute limit
// (error_code PROVIDER_RATE_LIMITED, queue-fairness Q3) is not a failure: it keeps its place in
// line under a new id (resending the spent id would only return the refunded job). Reached from
// the POST's 429 and, when that answer was lost (a backgrounded phone), from polling.
export const PROVIDER_LIMITED_CODE = 'PROVIDER_RATE_LIMITED'

function requeueAsNew(id: string, delayMs?: number) {
  const current = getJobs().find((job) => job.id === id)
  if (current?.status !== 'running') return
  const next = { ...requeue(current, Date.now(), delayMs), id: crypto.randomUUID() }
  const swapped = Object.fromEntries(Object.entries(views).map(([key, ids]) => [key, ids.map((value) => (value === id ? next.id : value))]))
  set(getJobs().map((job) => (job.id === id ? next : job)), swapped)
}

function settle(id: string, outcome: SubmitOutcome) {
  if (outcome.kind === 'limited' && outcome.settled) {
    requeueAsNew(id, outcome.retryAfterMs)
    pump()
    return
  }
  update(id, (current) => applyOutcome(current, outcome))
  pump()
}

// Sends every queued job the limit has room for. Safe to call any time; it is a no-op when
// nothing is due.
export function pump() {
  const now = Date.now()
  for (const id of nextToSend(getJobs(), limit, now)) {
    const job = jobs.find((candidate) => candidate.id === id)
    if (!job?.body) continue
    const { body } = job
    pendingPosts.add(id)
    update(id, (current) => markSent(current, now))
    void submitJob(id, body).then((outcome) => {
      pendingPosts.delete(id)
      settle(id, outcome)
    })
  }
}

// One polling pass over every running job (GenerationRunner ticks every few seconds; this
// decides whether a pass is due, pollIntervalMs), then a pump for queued jobs whose rate-limit
// wait is over. One GET answers for all of them (readJobs). `force` polls at once (the tab came
// back into view).
let lastPollAt = 0
let quietPolls = 0
// The runner ticks every 3 s, the same as the single-photo interval: a tick a few ms early must
// still count as due, or a single photo would be read every 6 s.
const POLL_SLACK_MS = 500

// Whether this pass changed the job (settled it, or gave up on one the server never saw).
function applyPolled(job: TrackedJob, view: JobView | 'missing' | undefined): boolean {
  if (view === 'missing') {
    if (pendingPosts.has(job.id) || Date.now() - (job.sentAt ?? job.startedAt) <= MISSING_GRACE_MS) return false
    update(job.id, (current) => current.status === 'running' && current.sentAt === job.sentAt
      ? applyError(current, { code: 'INTERNAL' }) : current)
    return true
  }
  if (!view) return false
  if (view.status === 'running') {
    // Held or not: the answer may say the server is now holding it (frees its slot).
    update(job.id, (current) => (current.status === 'running' ? applyView(current, view) : current))
    return false
  }
  if (view.status === 'failed' && view.error_code === PROVIDER_LIMITED_CODE) {
    requeueAsNew(job.id)
    return true
  }
  update(job.id, (current) => (current.status === 'running' ? applyView(current, view) : current))
  return true
}

export async function pollRunning(force = false): Promise<void> {
  const now = Date.now()
  const running = getJobs().filter((job) => job.status === 'running' &&
    (!pendingPosts.has(job.id) || now - (job.sentAt ?? job.startedAt) >= MISSING_GRACE_MS))
  if (running.length === 0 || (!force && now - lastPollAt < pollIntervalMs(running, quietPolls) - POLL_SLACK_MS)) {
    pump()
    return
  }
  lastPollAt = now
  const views = await readJobs(running.map((job) => job.id))
  const changed = running.map((job) => applyPolled(job, views?.get(job.id))).some(Boolean)
  quietPolls = changed ? 0 : quietPolls + 1
  pump()
}

// The signed-in account, from the app layout. Jobs restored for another account (the tab signed
// out and in as someone else) are dropped, not shown or resent; then restored jobs go out.
export function claimStore(userId: string) {
  getJobs()
  if (owner !== userId) {
    if (owner !== undefined) {
      limit = 1
      jobs = EMPTY
      views = {}
    }
    owner = userId
    set(jobs)
  }
  pump()
}

// The signed-in account claimStore was given, or undefined while unknown ('' for restored jobs of
// an unknown account). The batch upload ticket pool keys its tickets on it.
export const getStoreOwner = (): string | undefined => owner || undefined

// 解锁原图 (2044): the work is clean from now on; a settled job kept in this tab says so, so a
// reload does not bring back its marked state.
export function markJobUnlocked(id: string) {
  update(id, (job) => ({ ...job, mark: null }))
}

export function forgetJob(id: string) {
  set(getJobs().filter((job) => job.id !== id))
}
