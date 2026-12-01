import { randomUUID } from 'node:crypto'

import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { compensateJob, compensateJobs, jobsCsv, listJobs, loadJobsSummary, resolveUserScope } from '@/core/admin'
import { confirmJob, refundJob, reserveJob } from '@/core/jobs'

import { connectAdmin, createPricedTemplate, createUser, profileOf } from './helpers'
import { adminAccount } from './org-fixtures'
import { serviceSupabase } from './supabase-env'

// 出图记录 board (Owner 2026-12-01): batch compensation job by job through the single-job path,
// the summary of the filtered set (admin_jobs_summary, 2048) and the CSV export.

let db: Client
let template: string
const service = serviceSupabase()

async function job(userId: string, end: 'succeeded' | 'failed' | 'running' = 'succeeded') {
  const jobId = randomUUID()
  await reserveJob(service, { jobId, userId, module: 'image', templateId: template, source: 'web', inputs: { resolution: '2k' } })
  if (end === 'succeeded') await confirmJob(service, { jobId, outputKey: `outputs/${userId}/${jobId}.png` })
  if (end === 'failed') await refundJob(service, { jobId, errorCode: 'PROVIDER_TIMEOUT' })
  return jobId
}

beforeAll(async () => {
  db = await connectAdmin()
  template = await createPricedTemplate(db, { '1k': 1, '2k': 2, '3k': 3 })
})

afterAll(async () => {
  await db.end()
})

describe('batch compensation', () => {
  it('pays each eligible job once and reports every other job with its reason', async () => {
    const admin = await adminAccount(db, service)
    const user = await createUser(db, { credits: 20 })
    const [a, b, done, running, failed] = [await job(user), await job(user), await job(user), await job(user, 'running'), await job(user, 'failed')]
    await compensateJob(service, admin, done)
    const missing = randomUUID()
    const results = await compensateJobs(service, admin, [a, b, done, running, failed, missing, a])
    expect(results.map((r) => [r.jobId, r.outcome])).toEqual([
      [a, 'applied'],
      [b, 'applied'],
      [done, 'already'],
      [running, 'skipped'],
      [failed, 'skipped'],
      [missing, 'skipped'],
    ])
    // 20 - 5 jobs × 2 + failed refunded 2 + three compensations × 2.
    expect((await profileOf(db, user)).credits).toBe(18)
    // Running the same batch again pays nothing.
    expect((await compensateJobs(service, admin, [a, b])).map((r) => r.outcome)).toEqual(['already', 'already'])
    expect((await profileOf(db, user)).credits).toBe(18)
  })

  it('refuses a non-admin for the whole batch and an oversized batch', async () => {
    const user = await createUser(db, { credits: 10 })
    const a = await job(user)
    await expect(compensateJobs(service, user, [a])).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(compensateJobs(service, user, Array.from({ length: 51 }, () => randomUUID()))).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect((await profileOf(db, user)).credits).toBe(8)
  })
})

describe('summary and export of the filtered set', () => {
  it('counts the same jobs the list shows, across every page', async () => {
    const admin = await adminAccount(db, service)
    const user = await createUser(db, { credits: 20 })
    const [a] = [await job(user), await job(user), await job(user, 'failed')]
    await compensateJob(service, admin, a)
    const scope = await resolveUserScope(service, user)
    expect(await loadJobsSummary(service, { user }, scope.ids)).toMatchObject({ jobs: 3, credits: 4, failed: 1, compensated: 1, compensatedCredits: 2 })
    expect(await loadJobsSummary(service, { user, comp: 'no', status: 'succeeded' }, scope.ids)).toMatchObject({ jobs: 1, credits: 2, compensated: 0 })
    expect(await loadJobsSummary(service, { user, error: 'timeout' }, scope.ids)).toMatchObject({ jobs: 1, failed: 1 })
    expect((await listJobs(service, { user, error: 'timeout' })).items).toHaveLength(1)
    expect(await loadJobsSummary(service, { user }, [])).toMatchObject({ jobs: 0 })
  })

  it('exports the filtered set as CSV, a row per job, compensation included', async () => {
    const admin = await adminAccount(db, service)
    const user = await createUser(db, { credits: 20 })
    const [a, b] = [await job(user), await job(user)]
    await compensateJob(service, admin, a)
    const csv = await jobsCsv(service, { user }, 10)
    const rows = csv.replace(/^﻿/, '').trim().split('\r\n')
    expect(rows).toHaveLength(3)
    expect(rows.find((row) => row.includes(a))).toContain('"2"')
    expect(rows.find((row) => row.includes(b))).toBeDefined()
    expect(await jobsCsv(service, { user }, 1)).toMatch(/^﻿[^\n]+\r\n[^\n]+\r\n$/)
  })
})
