import { describe, expect, it } from 'vitest'

import { planRows, resultRows } from './batch-outcomes'
import type { AdminJob } from './job-row'

const job = (id: string, over: Partial<AdminJob> = {}): AdminJob => ({
  id,
  ref: id.slice(0, 8),
  createdAt: '2026-12-01T00:00:00Z',
  durationMs: 1000,
  userId: 'u',
  templateId: 't',
  status: 'succeeded',
  source: 'web',
  model: 'm',
  resolution: '1k',
  creditPool: 'paid',
  creditsCost: 20,
  errorCode: null,
  failureReason: null,
  attemptLines: [],
  orgWork: false,
  orgPaid: false,
  costUsd: null,
  hasUsage: false,
  deletedByUser: false,
  toggles: [],
  compensation: null,
  ...over,
})

const DONE = { credits: 20, pool: 'free' as const, at: '2026-12-01T01:00:00Z', adminId: null, admin: null }
const ok = job('aaaaaaaa-0000')
const ok2 = job('bbbbbbbb-0000', { creditPool: 'free', creditsCost: 30 })
const already = job('cccccccc-0000', { compensation: DONE })
const failed = job('dddddddd-0000', { status: 'failed' })
const running = job('eeeeeeee-0000', { status: 'running' })
const org = job('ffffffff-0000', { orgWork: true, orgPaid: true })

describe('batch compensation rows', () => {
  it('lists every selected job before confirming, with the reason for each skipped one', () => {
    expect(planRows([already, ok, failed, running, org, ok2]).map((row) => [row.ref, row.outcome, row.credits ?? row.reason])).toEqual([
      ['cccccccc', 'skipped', '之前已补偿'],
      ['aaaaaaaa', 'will', 20],
      ['dddddddd', 'skipped', '未成功，失败的单已自动退回积分'],
      ['eeeeeeee', 'skipped', '还在生成中'],
      ['ffffffff', 'skipped', '企业作品，由企业积分支付'],
      ['bbbbbbbb', 'will', 30],
    ])
  })

  it('itemises a selection where nothing can be compensated', () => {
    const rows = planRows([already, failed, org])
    expect(rows).toHaveLength(3)
    expect(rows.every((row) => row.outcome === 'skipped' && row.reason)).toBe(true)
  })

  it('keeps the skipped jobs in the result next to the paid ones, in selection order', () => {
    const rows = resultRows([already, ok, ok2], [
      { jobId: ok.id, outcome: 'applied', credits: 20 },
      { jobId: ok2.id, outcome: 'applied', credits: 30 },
    ])
    expect(rows.map((row) => [row.ref, row.outcome, row.credits ?? row.reason])).toEqual([
      ['cccccccc', 'skipped', '之前已补偿'],
      ['aaaaaaaa', 'applied', 20],
      ['bbbbbbbb', 'applied', 30],
    ])
  })

  it('shows the server outcome, and marks jobs the batch never reached after an error', () => {
    const rows = resultRows([ok, ok2, job('99999999-0000')], [
      { jobId: ok.id, outcome: 'already', credits: 20 },
      { jobId: ok2.id, outcome: 'error', message: '读取或写入失败' },
    ])
    expect(rows.map((row) => [row.outcome, row.reason])).toEqual([
      ['already', undefined],
      ['error', '读取或写入失败'],
      ['notRun', '前面一单出错，这一单没有处理'],
    ])
  })

  it('passes a server skip reason through', () => {
    const [row] = resultRows([ok], [{ jobId: ok.id, outcome: 'skipped', message: '企业作品不能补偿给个人。' }])
    expect(row).toMatchObject({ outcome: 'skipped', reason: '企业作品不能补偿给个人。' })
  })
})
