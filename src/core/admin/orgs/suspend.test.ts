import { describe, expect, it } from 'vitest'

import { savingSuspends } from './suspend'

describe('savingSuspends', () => {
  it('asks only when an active org is being suspended', () => {
    expect(savingSuspends('active', 'suspended')).toBe(true)
    expect(savingSuspends('active', 'active')).toBe(false)
    expect(savingSuspends('suspended', 'suspended')).toBe(false)
    expect(savingSuspends('suspended', 'active')).toBe(false)
  })
})
