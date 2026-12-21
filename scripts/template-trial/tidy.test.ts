import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { tidyTestRuns } = await import('./tidy')

const deps = { db: {} as never, store: {} as never }

function queue(size: number, failEach = 0) {
  let left = size
  return {
    cleanup: vi.fn(async () => ['a', 'b']),
    drain: vi.fn(async () => { const taken = Math.min(100, left) - failEach; left -= taken; return failEach }),
    queued: vi.fn(async () => left),
  }
}

describe('tidyTestRuns (the panel cleanup, run by the trial script)', () => {
  it('runs the cleanup and drains the queue 100 at a time until it is empty', async () => {
    const ops = queue(250)
    expect(await tidyTestRuns(deps, 'admin', ops)).toEqual({ removed: 2, left: 0 })
    expect(ops.cleanup).toHaveBeenCalledWith(deps.db, 'admin')
    expect(ops.drain).toHaveBeenCalledTimes(3)
  })

  it('does not drain an empty queue', async () => {
    const ops = queue(0)
    expect(await tidyTestRuns(deps, 'admin', ops)).toEqual({ removed: 2, left: 0 })
    expect(ops.drain).not.toHaveBeenCalled()
  })

  it('stops after a round that leaves files behind instead of retrying them in a loop', async () => {
    const ops = queue(250, 1)
    const result = await tidyTestRuns(deps, 'admin', ops)
    expect(ops.drain).toHaveBeenCalledTimes(1)
    expect(result.left).toBe(151)
  })
})
