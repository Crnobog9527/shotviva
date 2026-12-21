import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { tidyTestRuns } = await import('./tidy')

const deps = { db: {} as never, store: {} as never }
const keep = new Set(['p1'])

function queue(size: number, failEach = 0) {
  let left = size
  return {
    trim: vi.fn(async () => ({ runs: 2, photos: 1 })),
    drain: vi.fn(async () => { const taken = Math.min(100, left) - failEach; left -= taken; return failEach }),
    queued: vi.fn(async () => left),
  }
}

describe('tidyTestRuns (the 30-day half of the panel cleanup, run by the trial script)', () => {
  it('runs the cleanup and drains the queue 100 at a time until it is empty', async () => {
    const ops = queue(250)
    expect(await tidyTestRuns(deps, keep, ops)).toEqual({ runs: 2, photos: 1, left: 0 })
    expect(ops.trim).toHaveBeenCalledWith(deps.db, keep)
    expect(ops.drain).toHaveBeenCalledTimes(3)
  })

  it('does not drain an empty queue', async () => {
    const ops = queue(0)
    expect(await tidyTestRuns(deps, keep, ops)).toEqual({ runs: 2, photos: 1, left: 0 })
    expect(ops.drain).not.toHaveBeenCalled()
  })

  it('stops after a round that leaves files behind instead of retrying them in a loop', async () => {
    const ops = queue(250, 1)
    const result = await tidyTestRuns(deps, keep, ops)
    expect(ops.drain).toHaveBeenCalledTimes(1)
    expect(result.left).toBe(151)
  })
})
