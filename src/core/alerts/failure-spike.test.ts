import { describe, expect, it, vi } from 'vitest'

import { failureMix, isSpike, readFailureStats, spikeAlert } from './failure-spike'

describe('failure spike rule: ≥ 5 failed and ≥ 30% in the last 60 minutes', () => {
  it('needs both the count and the rate', () => {
    expect(isSpike({ failed: 5, total: 16 })).toBe(true) // 31%
    expect(isSpike({ failed: 5, total: 17 })).toBe(false) // 29%
    expect(isSpike({ failed: 4, total: 4 })).toBe(false) // 100%, but only 4
    expect(isSpike({ failed: 0, total: 0 })).toBe(false)
  })

  it('reads two counts (no rows) over the last hour, declined photos not counted as failed', async () => {
    const calls: string[][] = []
    const query = (counts: number) => {
      const steps: string[] = []
      calls.push(steps)
      const chain = {
        gte: (column: string, value: string) => (steps.push(`gte ${column} ${value}`), chain),
        neq: (column: string, value: string) => (steps.push(`neq ${column} ${value}`), chain),
        eq: (column: string, value: string) => (steps.push(`eq ${column} ${value}`), chain),
        or: (filter: string) => (steps.push(`or ${filter}`), chain),
        limit: (n: number) => (steps.push(`limit ${n}`), chain),
        abortSignal: () => Promise.resolve({ count: counts, error: null }),
      }
      return chain
    }
    const counts = [20, 7]
    const select = vi.fn(() => query(counts.shift() ?? 0))
    const db = { from: () => ({ select }) }
    const stats = await readFailureStats(db as never, Date.parse('2026-11-08T10:30:00Z'))
    expect(stats).toEqual({ failed: 7, total: 20 })
    expect(select).toHaveBeenCalledWith('id', { count: 'exact' })
    expect(calls[0]).toEqual(['gte created_at 2026-11-08T09:30:00.000Z', 'neq status running', 'limit 1'])
    expect(calls[1]).toEqual(['gte created_at 2026-11-08T09:30:00.000Z', 'eq status failed', 'or error_code.is.null,error_code.neq.CONTENT_REJECTED', 'limit 1'])
  })

  it('builds the alert', () => {
    expect(spikeAlert({ failed: 6, total: 10 })).toEqual({ kind: 'generation_spike', failed: 6, total: 10, windowMinutes: 60 })
  })
})

describe('failure mix: the most common reason and line (2026-12-09)', () => {
  const line = '542260e3-299a-4b3d-b1fd-52f6bac1ff3e/doubao-seedream-5-5-261028'
  it('takes the last attempt reason, falling back to error_code, and the most common provider', () => {
    const mix = failureMix([
      { provider: line, error_code: 'PROVIDER_FAILED', provider_attempts: [{ n: 1, reason: 'truncated_body', network: 'UND_ERR_SOCKET' }] },
      { provider: line, error_code: 'PROVIDER_TIMEOUT', provider_attempts: [{ n: 1, reason: 'network', network: 'ECONNRESET' }, { n: 2, reason: 'deadline_in_body' }] },
      { provider: line, error_code: 'PROVIDER_FAILED', provider_attempts: [{ n: 1, reason: 'deadline_in_body' }] },
      { provider: 'other/gpt', error_code: 'PROVIDER_TIMEOUT', provider_attempts: null },
    ])
    expect(mix).toEqual({ reason: 'deadline_in_body', reasonCount: 2, provider: line, providerCount: 3 })
    expect(failureMix([])).toBeNull()
  })

  it('names network failures with their code', () => {
    expect(failureMix([{ provider: null, error_code: 'PROVIDER_FAILED', provider_attempts: [{ n: 1, reason: 'network', network: 'ECONNRESET' }] }]))
      .toMatchObject({ reason: 'network_ECONNRESET', provider: null })
  })
})
