import { beforeEach, expect, it, vi } from 'vitest'

import { forgetAllOpened, forgetOpened, recallOpened, rememberOpened } from './opened-checkouts'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('window', { sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } })
})

it('hands back the attempt that opened a Waffo page for the same purchase, for 29 minutes', () => {
  const card = { body: 'card', id: 'a', created: 0 }
  rememberOpened(card, 0)
  rememberOpened({ body: 'alipay', id: 'b', created: 10 }, 10)
  expect(recallOpened('card', 60_000)).toEqual(card)
  expect(recallOpened('pack', 60_000)).toBeNull()
  expect(recallOpened('card', 29 * 60_000)).toBeNull()
})

it('forgets an attempt the server refused, and survives storage that throws', () => {
  const card = { body: 'card', id: 'a', created: 0 }
  rememberOpened(card, 0)
  forgetOpened(card, 1)
  expect(recallOpened('card', 2)).toBeNull()
  vi.stubGlobal('window', { sessionStorage: { getItem: () => { throw new Error('off') }, setItem: () => { throw new Error('off') } } })
  expect(() => rememberOpened(card, 0)).not.toThrow()
  expect(recallOpened('card', 1)).toBeNull()
})

it('forgets every opened page once the buyer is back from a payment', () => {
  rememberOpened({ body: 'pack', id: 'a', created: 0 }, 0)
  forgetAllOpened()
  expect(recallOpened('pack', 1)).toBeNull()
})
