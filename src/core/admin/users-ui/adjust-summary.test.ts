import { describe, expect, it } from 'vitest'

import { adjustSummary, parseAmount, showsRefundHint, type AdjustDraft } from './adjust-summary'

const draft = (over: Partial<AdjustDraft> = {}): AdjustDraft => ({ pool: 'paid', amount: '50', reason: '补偿', ...over })
const one = [{ free: 10, paid: 100 }]

describe('调整积分 summary line', () => {
  it('asks for a pool first: nothing is pre-selected', () => {
    expect(adjustSummary(draft({ pool: null }), one)).toEqual({ text: '先选要调的积分池（付费或免费）。', tone: 'muted', ready: false })
  })

  it('takes whole, non-zero amounts within the limit only', () => {
    expect(parseAmount('50')).toBe(50)
    expect(parseAmount('-100000')).toBe(-100000)
    for (const bad of ['', ' ', '0', '1.5', '100001', 'abc']) expect(parseAmount(bad)).toBeNull()
    expect(adjustSummary(draft({ amount: '' }), one).tone).toBe('muted')
    expect(adjustSummary(draft({ amount: '1.5' }), one)).toMatchObject({ tone: 'error', ready: false })
  })

  it('shows before → after for one user and waits for the reason', () => {
    expect(adjustSummary(draft(), one)).toEqual({ text: '付费积分加 50：余额 100 → 150。', tone: 'muted', ready: true })
    expect(adjustSummary(draft({ pool: 'free', amount: '-4', reason: ' ' }), one)).toEqual({ text: '免费积分扣 4：余额 10 → 6。再填写原因。', tone: 'muted', ready: false })
    expect(adjustSummary(draft({ pool: 'free', amount: '-11' }), one)).toEqual({ text: '免费积分余额 10，扣 11 后会小于 0，不能提交。', tone: 'error', ready: false })
  })

  it('shows the ranges for a batch, and refuses one that would take someone below zero', () => {
    const many = [{ free: 0, paid: 20 }, { free: 5, paid: 300 }, { free: 5, paid: 20 }]
    expect(adjustSummary(draft({ amount: '-20' }), many)).toEqual({ text: '给 3 人的付费积分各扣 20：余额 20–300 → 0–280。', tone: 'muted', ready: true })
    expect(adjustSummary(draft({ pool: 'free', amount: '7' }), many).text).toBe('给 3 人的免费积分各加 7：余额 0–5 → 7–12。')
    expect(adjustSummary(draft({ pool: 'free', amount: '-1' }), many)).toEqual({ text: '其中 1 人免费积分扣 1 后会小于 0，整批不会执行。', tone: 'error', ready: false })
  })

  it('points at the order clawback for a negative paid amount only', () => {
    expect(showsRefundHint(draft({ amount: '-5' }))).toBe(true)
    expect(showsRefundHint(draft({ amount: '5' }))).toBe(false)
    expect(showsRefundHint(draft({ pool: 'free', amount: '-5' }))).toBe(false)
    expect(showsRefundHint(draft({ pool: null, amount: '-5' }))).toBe(false)
  })
})
