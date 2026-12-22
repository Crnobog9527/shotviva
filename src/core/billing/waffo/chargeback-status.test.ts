import { describe, expect, it } from 'vitest'

import { chargebackNeedsResponse, chargebackOutcome } from './chargeback-status'

describe('chargebackOutcome', () => {
  it('reads every state the Waffo docs name, in either spelling', () => {
    for (const status of ['WON', 'Withdrawn', 'SETTLED']) expect(chargebackOutcome(status)).toEqual({ outcome: 'won', known: true })
    for (const status of ['LOST', 'Accepted', 'EXPIRED', 'SECOND_CYCLE_LOST']) expect(chargebackOutcome(status)).toEqual({ outcome: 'lost', known: true })
    for (const status of ['ACTION_REQUIRED', 'Second cycle — action required', 'UNDER_REVIEW', 'Escalated to second cycle']) {
      expect(chargebackOutcome(status)).toEqual({ outcome: 'open', known: true })
    }
  })

  it('never settles a case on a status it does not know', () => {
    for (const status of [null, '', 'NOT_WON', 'WON_PARTIALLY', 'NOT_ACCEPTED']) expect(chargebackOutcome(status)).toEqual({ outcome: 'open', known: false })
  })

  it('only an action-required state waits for the Owner', () => {
    expect(chargebackNeedsResponse('ACTION_REQUIRED')).toBe(true)
    expect(chargebackNeedsResponse('SECOND_CYCLE_ACTION_REQUIRED')).toBe(true)
    expect(chargebackNeedsResponse('UNDER_REVIEW')).toBe(false)
  })
})
