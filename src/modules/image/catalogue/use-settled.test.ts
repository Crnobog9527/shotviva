import { describe, expect, it } from 'vitest'

import { shownValue, type Held } from './use-settled'

// Create streams the account's part (balance, tier, limits) as a promise, and router.refresh()
// (each time a photo settles or a failed one is retried) streams it again as a new one. The
// dialogs hang off this value: while it is non-null they stay mounted.
describe('useSettled across a refresh', () => {
  const pending = <T,>() => new Promise<T>(() => undefined)

  it('is null only before the first promise lands', () => {
    expect(shownValue(pending<string>(), null)).toBeNull()
    expect(shownValue(pending<string>(), { value: 'first' })).toBe('first')
  })

  it('keeps the last value while a refreshed promise is on its way, so Batch create is not unmounted', () => {
    // First load, the account's read lands.
    let held: Held<string> = null
    const first = pending<string>()
    expect(shownValue(first, held)).toBeNull()
    held = { value: 'balance 100' }
    expect(shownValue(first, held)).toBe('balance 100')
    // Retry → a job goes from failed back to queued → router.refresh() → a new promise.
    const refreshed = pending<string>()
    expect(shownValue(refreshed, held)).toBe('balance 100')
    // It lands: the newer value, still never null in between.
    held = { value: 'balance 90' }
    expect(shownValue(refreshed, held)).toBe('balance 90')
  })

  it('passes a plain value through and keeps a settled null', () => {
    expect(shownValue('now', null)).toBe('now')
    expect(shownValue(pending<string | null>(), { value: null })).toBeNull()
  })
})
