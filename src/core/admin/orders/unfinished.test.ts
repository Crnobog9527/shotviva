import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { minutesBetween } from './unfinished'
import { UNFINISHED_COPY } from './unfinished-copy'
import { unfinishedHref } from './unfinished-view'

describe('发起支付未完成', () => {
  it('counts whole minutes from sign-up to the checkout, never negative', () => {
    expect(minutesBetween('2026-12-01T10:00:00Z', '2026-12-01T10:07:59Z')).toBe(7)
    expect(minutesBetween('2026-12-01T10:00:00Z', '2026-12-01T09:59:00Z')).toBe(0)
  })

  it('writes the gap in minutes, hours or days', () => {
    expect(UNFINISHED_COPY.sinceSignup(12)).toBe('12 分钟')
    expect(UNFINISHED_COPY.sinceSignup(125)).toBe('2 小时 5 分')
    expect(UNFINISHED_COPY.sinceSignup(3 * 1440 + 5)).toBe('3 天')
  })

  it('keeps the filter and the cursor in the address', () => {
    expect(unfinishedHref(false, null)).toBe('/admin/orders/unfinished')
    expect(unfinishedHref(true, 'abc')).toBe('/admin/orders/unfinished?all=1&c=abc')
  })
})
