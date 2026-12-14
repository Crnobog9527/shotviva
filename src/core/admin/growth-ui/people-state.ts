import type { A7sState } from '../analytics/a7s-load'
import type { A7sTop } from '../analytics/a7s-read'
import type { People } from '../growth/people'
import type { PeopleBlock } from '../growth/load'
import { GROWTH_COPY as COPY } from './copy'

// Where PostHog's half of the overview stands while the database half is already on screen.
export type PeopleState = PeopleBlock | { status: 'loading' }

// A7s's headline numbers while PostHog is off; null while PostHog is in use (A7s is then not read).
export type A7sTopState = A7sState<A7sTop> | { status: 'loading' }

export const peopleData = (state: PeopleState): People | null => (state.status === 'ok' ? state.data : null)

// Visitors for the headline and the funnel: PostHog's while it is read, else A7s's people.
export type Visitors = { current: number; previous: number | null; from: 'posthog' | 'a7s' }

export function visitorsOf(people: PeopleState, a7s: A7sTopState | null): Visitors | null {
  const seen = peopleData(people)
  if (seen) return { current: seen.current.visitors, previous: seen.previous.visitors, from: 'posthog' }
  if (a7s?.status === 'ok') return { current: a7s.data.current.visitors, previous: a7s.data.previous?.visitors ?? null, from: 'a7s' }
  return null
}

// PostHog is not read and A7s stands in for it: the steps only PostHog had move to 「漏斗」.
export const a7sInUse = (people: PeopleState, a7s: A7sTopState | null): boolean => a7s !== null && people.status === 'unconfigured'

export function missingText(state: PeopleState): string {
  if (state.status === 'loading') return COPY.funnel.loading
  return state.status === 'unconfigured' ? COPY.funnel.notConnected : COPY.funnel.missing
}

// Why there is no visitor number, when A7s is the source.
export function visitorsMissingText(people: PeopleState, a7s: A7sTopState | null): string {
  if (!a7s || !a7sInUse(people, a7s)) return missingText(people)
  if (a7s.status === 'loading') return COPY.funnel.a7sLoading
  return a7s.status === 'unconfigured' ? COPY.funnel.a7sNotConnected : COPY.funnel.a7sMissing
}
