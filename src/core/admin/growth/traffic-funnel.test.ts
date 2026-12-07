import { describe, expect, it } from 'vitest'

import { funnelIsEmpty, trafficFunnel } from './traffic-funnel'

const db = (signups: number, firstImage: number, paid: number) => ({ signups, new_users: { first_image: firstImage, checkout: 0, paid } })

describe('trafficFunnel', () => {
  it('counts each step and what was lost since the one before', () => {
    const steps = trafficFunnel(db(50, 20, 5), 1000)
    expect(steps.map((s) => [s.key, s.count, s.lost])).toEqual([['visitors', 1000, 0], ['signup', 50, 950], ['image', 20, 30], ['paid', 5, 15]])
    expect(steps[1]?.share).toBeCloseTo(0.05)
    expect(steps[3]?.share).toBeCloseTo(0.25)
  })

  it('without a visitor number starts at sign-ups and does not invent one', () => {
    const steps = trafficFunnel(db(50, 20, 5), null)
    expect(steps[0]).toEqual({ key: 'visitors', count: null, lost: 0, share: null })
    expect(steps[1]).toMatchObject({ count: 50, lost: 0, share: null })
    expect(steps[2]).toMatchObject({ lost: 30 })
  })

  it('hides the share when a step has more people than the one before (a source that missed visitors)', () => {
    const steps = trafficFunnel(db(50, 20, 5), 30)
    expect(steps[1]).toMatchObject({ count: 50, lost: 0, share: null })
  })

  it('is empty only with no visitors number and no sign-ups', () => {
    expect(funnelIsEmpty(trafficFunnel(db(0, 0, 0), null))).toBe(true)
    expect(funnelIsEmpty(trafficFunnel(db(3, 0, 0), null))).toBe(false)
    expect(funnelIsEmpty(trafficFunnel(db(0, 0, 0), 12))).toBe(false)
  })
})
