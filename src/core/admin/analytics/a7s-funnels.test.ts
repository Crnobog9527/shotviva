import { describe, expect, it } from 'vitest'

import { buildFunnels } from './a7s-funnels'

const r = (key: string, visitors: number) => ({ key, visitors, pageviews: visitors, aiVisits: 0, revenueUsd: null })

describe('A7s event funnels', () => {
  const events = [
    r('signup', 40), r('generate', 25), r('checkout_start', 10), r('revenue', 4),
    r('template_share_open', 30), r('template_collection_open', 20), r('template_share_signup_start', 6), r('template_collection_signup_start', 2),
    r('template_view', 300), r('upload', 90),
  ]
  const [main, pricing, share, generator] = buildFunnels({ events, home: 1000, pricing: 200 })

  it('main: home → signup → generate → checkout (no payment step: payments carry no visitor), each with its share of the step before', () => {
    expect(main?.steps.map((s) => [s.key, s.visitors])).toEqual([['home', 1000], ['signup', 40], ['generate', 25], ['checkout_start', 10]])
    expect(main?.steps[0]?.ofPrevious).toBeNull()
    expect(main?.steps[1]?.ofPrevious).toBeCloseTo(0.04)
    expect(main?.steps[3]?.ofPrevious).toBeCloseTo(0.4)
  })

  it('pricing and generator start from their pages', () => {
    expect(pricing?.steps.map((s) => s.visitors)).toEqual([200, 10])
    expect(generator?.steps.map((s) => s.visitors)).toEqual([1000, 300, 90, 40])
  })

  it('share adds the template and collection events and says the step is summed', () => {
    expect(share?.steps.map((s) => [s.visitors, s.summed])).toEqual([[50, true], [8, true], [40, false], [25, false]])
    // 40 sign-ups after 8 sign-up taps: not a sequence, so no share above 100%.
    expect(share?.steps[2]?.ofPrevious).toBeNull()
  })

  it('a failed page read leaves that step without a number; events not sent are zero', () => {
    const [m] = buildFunnels({ events: [], home: null, pricing: null })
    expect(m?.steps.map((s) => s.visitors)).toEqual([null, 0, 0, 0])
    expect(m?.steps[1]?.ofPrevious).toBeNull()
  })
})
