import { describe, expect, it } from 'vitest'

import { canConfirm, cleanReason, pickReason, REASON_MAX } from './confirm'

describe('confirm dialog rules', () => {
  it('needs a reason only when the action requires one', () => {
    expect(canConfirm({ reason: '', required: false, pending: false, blocked: false })).toBe(true)
    expect(canConfirm({ reason: '   ', required: true, pending: false, blocked: false })).toBe(false)
    expect(canConfirm({ reason: '客户要求', required: true, pending: false, blocked: false })).toBe(true)
  })

  it('stays disabled while running or blocked', () => {
    expect(canConfirm({ reason: 'x', required: true, pending: true, blocked: false })).toBe(false)
    expect(canConfirm({ reason: 'x', required: false, pending: false, blocked: true })).toBe(false)
  })

  it('trims and caps the reason', () => {
    expect(cleanReason('  线下到账 ')).toBe('线下到账')
    expect(cleanReason('a'.repeat(REASON_MAX + 10))).toHaveLength(REASON_MAX)
  })

  it('a picked common reason replaces the typed text', () => {
    expect(pickReason('', '客户要求')).toBe('客户要求')
    expect(pickReason('别的', '客户要求')).toBe('客户要求')
    expect(pickReason(' 客户要求 ', '客户要求')).toBe(' 客户要求 ')
  })
})
