// Waffo's chargeback status (docs.waffo.ai Webhooks and Risk, read 2026-12-22) is an open string
// and its docs name the final states in words only. Pure, shared by the webhook and the admin page.

const WON = ['WON', 'WITHDRAWN', 'SETTLED']
const LOST = ['LOST', 'ACCEPTED', 'EXPIRED']
const WAITING = ['ACTION_REQUIRED', 'UNDER_REVIEW', 'ESCALATED', 'ESCALATED_TO_SECOND_CYCLE']

// 'Second cycle — action required' and SECOND_CYCLE_ACTION_REQUIRED are the same state; the cycle
// itself is a field of its own (lifeCycle).
const normal = (status: string) => status.toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, '').replace(/^(FIRST|SECOND)_CYCLE_/, '')

// known: false for a status we have never read about. It counts as open, so nothing is given back.
export function chargebackOutcome(status: string | null): { outcome: 'open' | 'won' | 'lost'; known: boolean } {
  const value = normal(status ?? '')
  if (WON.includes(value)) return { outcome: 'won', known: true }
  if (LOST.includes(value)) return { outcome: 'lost', known: true }
  return { outcome: 'open', known: WAITING.includes(value) }
}

export const chargebackNeedsResponse = (status: string): boolean => normal(status) === 'ACTION_REQUIRED'
