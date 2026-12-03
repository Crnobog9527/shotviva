import { describe, expect, it } from 'vitest'

import { parseTab, stepTab, withTabParam } from './tab-param'

const TABS = ['overview', 'jobs', 'ledger'] as const

describe('detail tab in the address', () => {
  it('reads a known tab and falls back on anything else', () => {
    expect(parseTab('jobs', TABS, 'overview')).toBe('jobs')
    expect(parseTab('JOBS', TABS, 'overview')).toBe('overview')
    expect(parseTab('', TABS, 'overview')).toBe('overview')
    expect(parseTab(null, TABS, 'jobs')).toBe('jobs')
    expect(parseTab(undefined, TABS, 'overview')).toBe('overview')
  })

  it('sets and drops the param, keeping the rest of the address', () => {
    expect(withTabParam('/admin/users?user=a&page=2#x', 'utab', 'jobs')).toBe('/admin/users?user=a&page=2&utab=jobs#x')
    expect(withTabParam('https://shotviva.com/admin/users?user=a&utab=jobs', 'utab', 'ledger')).toBe('/admin/users?user=a&utab=ledger')
    expect(withTabParam('/admin/users?user=a&utab=jobs', 'utab', null)).toBe('/admin/users?user=a')
  })

  it('moves with the arrow keys, wrapping at both ends', () => {
    expect(stepTab(TABS, 'overview', 'ArrowRight')).toBe('jobs')
    expect(stepTab(TABS, 'ledger', 'ArrowRight')).toBe('overview')
    expect(stepTab(TABS, 'overview', 'ArrowLeft')).toBe('ledger')
    expect(stepTab(TABS, 'jobs', 'Home')).toBe('overview')
    expect(stepTab(TABS, 'jobs', 'End')).toBe('ledger')
    expect(stepTab(TABS, 'jobs', 'Enter')).toBeNull()
  })
})
