import { describe, expect, it } from 'vitest'

import type { JobView } from '@/core/jobs'

import { applyError, applyView, restore, runningCount, serialize, type TrackedJob } from './job-model'

const job: TrackedJob = {
  id: '11111111-1111-4111-8111-111111111111',
  templateId: 'pure-white',
  templateName: 'Pure White',
  resolution: '1k',
  aspect: 'original',
  credits: 2,
  inputKey: 'inputs/u/a.jpg',
  batchSize: 1,
  queuedAt: 1_000,
  startedAt: 1_000,
  status: 'running',
  fileUrl: null,
  creditPool: null,
  failure: null,
  previewUrl: 'blob:x',
}

const view = (patch: Partial<JobView>): JobView => ({
  id: job.id,
  status: 'running',
  credit_pool: 'free',
  visibility: 'public',
  template_id: 'pure-white',
  credits_cost: 2,
  error_code: null,
  file_url: null,
  created_at: '',
  finished_at: null,
  ...patch,
})

describe('job model', () => {
  it('settles from the server view', () => {
    expect(applyView(job, view({})).status).toBe('running')
    const done = applyView(job, view({ status: 'succeeded', file_url: '/api/files/x', credit_pool: 'paid' }))
    expect(done).toMatchObject({ status: 'succeeded', fileUrl: '/api/files/x', creditPool: 'paid' })
    expect(applyView(job, view({ status: 'failed', error_code: 'CONTENT_REJECTED' })).failure?.code).toBe('CONTENT_REJECTED')
  })

  it('keeps whether credits came back from an error body', () => {
    expect(applyError(job, { code: 'GENERATION_FAILED', message: 'x', refunded: true }).failure).toEqual({ code: 'GENERATION_FAILED', message: 'x', refunded: true })
    expect(applyError(job, { code: 'RATE_LIMITED' }).failure?.refunded).toBeNull()
  })

  it('stamps when a job settled, which decides how long a refresh keeps its result', () => {
    expect(applyView(job, view({ status: 'succeeded', file_url: '/api/files/x' }), 9_000).settledAt).toBe(9_000)
    expect(applyError(job, { code: 'GENERATION_FAILED' }, 9_500).settledAt).toBe(9_500)
    expect(applyView(job, view({}), 9_000).settledAt).toBeUndefined()
  })

  it('keeps the tier a TIER_REQUIRED answer names, for the paywall', () => {
    expect(applyError(job, { code: 'TIER_REQUIRED', required_tier: 'max' }).failure?.requiredTier).toBe('max')
  })

  it('restores a job saved before T28 (no queue fields) for polling only', () => {
    const old = { ...job, batchSize: undefined, queuedAt: undefined }
    expect(restore(JSON.stringify([old]), 2_000)[0]).toMatchObject({ status: 'running', batchSize: 1, queuedAt: 1_000 })
  })

  it('drops a queued job left for more than an hour', () => {
    const waiting = { ...job, status: 'queued' as const, startedAt: 0, body: undefined }
    expect(restore(serialize([waiting]), 1_000 + 30 * 60_000)).toHaveLength(1)
    expect(restore(serialize([waiting]), 1_000 + 61 * 60_000)).toEqual([])
  })

  it('persists running jobs without the tab-only preview and drops stale ones', () => {
    const raw = serialize([job, { ...job, id: 'done', status: 'succeeded' }])
    const back = restore(raw, 2_000)
    expect(back).toHaveLength(1)
    expect(back[0]).not.toHaveProperty('previewUrl')
    // An unheld running job older than six minutes died with its function: not restored (nor resent).
    expect(restore(raw, 1_000 + 7 * 60_000)).toEqual([])
    expect(restore(raw, 1_000 + 14 * 60_000)).toEqual([])
    expect(restore('not json', 0)).toEqual([])
  })

  it('keeps a held job past six minutes until its hold ends, polled, never resent', () => {
    const body = { template_id: 'pure-white', input_key: 'inputs/u/a.jpg', inputs: { copy: {}, aspect_ratio: 'original', resolution: '1k' } } as unknown as TrackedJob['body']
    const held = applyView({ ...job, body }, view({ status: 'running', recovery_until: new Date(1_000 + 12 * 60_000).toISOString() }))
    expect(held.heldUntil).toBe(1_000 + 12 * 60_000)
    const back = restore(serialize([held]), 1_000 + 10 * 60_000)
    expect(back).toHaveLength(1)
    expect(back[0]).toMatchObject({ status: 'running' })
    expect(restore(serialize([held]), 1_000 + 12 * 60_000 + 1)).toEqual([])
  })
})

describe('runningCount', () => {
  const tracked = (id: string, status: TrackedJob['status'], heldUntil?: number): TrackedJob => ({ ...job, id, status, heldUntil })
  it('adds this tab\'s live jobs to the server list and takes out settled and held ones', () => {
    const jobs = [tracked('a', 'running'), tracked('b', 'succeeded'), tracked('c', 'running', Date.parse('2026-12-10T12:05:00Z'))]
    // Server list: b (settled here), c (held here), x (another tab). Live: a and x.
    expect(runningCount(['b', 'c', 'x'], jobs)).toBe(2)
  })

  it('a held job frees the Create button', () => {
    expect(runningCount(['c'], [tracked('c', 'running', Date.parse('2026-12-10T12:05:00Z'))])).toBe(0)
  })
})
