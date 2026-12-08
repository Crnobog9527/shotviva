import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { handoffHash, newHandoffToken } = await import('./token')
const { isHandoffToken } = await import('./link')

describe('hand-off references', () => {
  it('are 32 random bytes, different every time', () => {
    const one = newHandoffToken()
    expect(isHandoffToken(one)).toBe(true)
    expect(Buffer.from(one.slice(4), 'hex')).toHaveLength(32)
    expect(newHandoffToken()).not.toBe(one)
  })

  it('reach the database only as a sha256 hex digest', () => {
    const token = newHandoffToken()
    const hash = handoffHash(token)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain(token.slice(4))
    expect(handoffHash(token)).toBe(hash)
    expect(handoffHash('svh_short')).toBeNull()
    expect(handoffHash(42)).toBeNull()
  })
})
