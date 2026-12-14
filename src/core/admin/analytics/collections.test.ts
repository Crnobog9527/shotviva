import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const { collectionIds, shapeA7s } = await import('./collections')

const r = (key: string, visitors: number, pageviews = visitors) => ({ key, visitors, pageviews, aiVisits: 0, revenueUsd: null })

describe('template collection block (§5.1g) from A7s', () => {
  it('takes the two collection events from the event breakdown, sign-ups from share_collection_id, titles from the database', () => {
    const events = [r('template_collection_open', 12, 20), r('template_collection_signup_start', 4, 5), r('signup', 30)]
    const byCollection = [r('a2p138a5lj0w', 9, 15), r('not-an-id', 1), r('zzzzzzzzzzzz', 3)]
    const signups = [r('a2p138a5lj0w', 2), r('(none)', 7)]
    expect(shapeA7s(events, byCollection, signups, new Map([['a2p138a5lj0w', 'Spring menu']]))).toEqual({
      status: 'ok',
      opens: { visitors: 12, events: 20 },
      signupStarts: { visitors: 4, events: 5 },
      signups: 2,
      top: [{ id: 'a2p138a5lj0w', title: 'Spring menu', visitors: 9, signups: 2 }, { id: 'zzzzzzzzzzzz', title: null, visitors: 3, signups: 0 }],
    })
    expect(collectionIds(byCollection)).toEqual(['a2p138a5lj0w', 'zzzzzzzzzzzz'])
  })

  it('reads zero for events not sent yet', () => {
    expect(shapeA7s([], [], [], new Map())).toMatchObject({ opens: { visitors: 0, events: 0 }, signupStarts: { visitors: 0, events: 0 }, signups: 0, top: [] })
  })
})
