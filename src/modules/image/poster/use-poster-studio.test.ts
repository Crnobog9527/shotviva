import { describe, expect, it } from 'vitest'

import { RESOLUTIONS } from '@/core/templates/output-options'

import { setState } from './editor/generate-panel'
import { defaultResolution, posterJob, sortFailure } from './use-poster-studio'

// Tiers by position (Standard, HD, Max), so the test holds whatever the Max id is called.
const [standard, hd, max] = RESOLUTIONS

describe('defaultResolution', () => {
  it('starts on 2K whenever the template sells it, 1K included or not', () => {
    expect(defaultResolution([standard, hd, max])).toBe('2k')
    expect(defaultResolution([hd, max])).toBe('2k')
  })

  it('falls back to the first tier the template sells', () => {
    expect(defaultResolution([standard])).toBe(standard)
    expect(defaultResolution([max])).toBe(max)
    expect(defaultResolution([])).toBe('2k')
  })
})

// A 429 from 整理内容 keeps the pasted text on the paste step with 「太频繁」, never an empty editor.
describe('sortFailure', () => {
  it('keeps the paste step when the hour is used up, opens the blocks otherwise', () => {
    expect(sortFailure({ status: 'error', code: 'RATE_LIMITED' })).toBe('rateLimited')
    expect(sortFailure({ status: 'failed' })).toBe('sortFailed')
    expect(sortFailure({ status: 'error', code: 'INTERNAL' })).toBe('sortFailed')
  })
})

// Every poster of a set sends the set's one pool as the choice (2042), so a free-only account's
// free credits pay a 2K set; without it the server would charge 2K from the paid pool (1996).
describe('posterJob', () => {
  const template = { id: 'poster-a', name: 'Poster A', creditsCost: { '1k': 0, '2k': 120, '4k': 360 } as Record<(typeof RESOLUTIONS)[number], number> }
  it('sends the chosen pool with the poster reference and the tier price', () => {
    const job = posterJob(template, { resolution: '2k', aspect: '9:16', setId: 'set-1', part: 1, slots: null, pool: 'free' })
    expect(job.body).toEqual({
      template_id: 'poster-a', input_key: null, expected_credits: 120,
      inputs: { copy: {}, aspect_ratio: '9:16', resolution: '2k' }, poster: { set_id: 'set-1', part: 1 }, pool_choice: 'free',
    })
    expect(posterJob(template, { resolution: '4k', aspect: '9:16', setId: 'set-1', part: 0, slots: { prize: 'k' }, pool: 'paid' }).body)
      .toMatchObject({ pool_choice: 'paid', expected_credits: 360, input_slots: { prize: 'k' } })
  })
})

describe('setState (the generate dialog for a poster set)', () => {
  it('lets one pool pay the whole set at any tier, asks when both do, never mixes', () => {
    expect(setState({ paid: 0, free: 200 }, 120, 1)).toEqual({ kind: 'generate', cost: 120, pools: ['free'], count: 1 })
    expect(setState({ paid: 500, free: 200 }, 120, 1)).toMatchObject({ pools: ['paid', 'free'] })
    expect(setState({ paid: 100, free: 100 }, 120, 2)).toEqual({ kind: 'get-credits', cost: 120, needed: 20, count: 2 })
  })
})
