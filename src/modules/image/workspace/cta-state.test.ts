import { describe, expect, it } from 'vitest'

import { canAfford, canAffordAtTier, ctaState, type CtaInput } from './cta-state'

// Either pool pays any tier, batches too (Owner 2026-11-29, ARCHITECTURE §6.1, 2042): `pools`
// lists every pool that covers the whole run, paid first; the generate dialog asks when there are two.
const base: CtaInput = { balance: { paid: 0, free: 6 }, cost: 2, tier: '1k', running: 0, limit: 2, photo: 'ready' }

describe('ctaState', () => {
  it('lists every pool that covers the run, at any tier', () => {
    expect(ctaState(base)).toEqual({ kind: 'generate', cost: 2, pools: ['free'], count: 1 })
    expect(ctaState({ ...base, tier: '4k', cost: 6 })).toEqual({ kind: 'generate', cost: 6, pools: ['free'], count: 1 })
    expect(ctaState({ ...base, balance: { paid: 50, free: 6 } })).toMatchObject({ kind: 'generate', pools: ['paid', 'free'] })
    expect(ctaState({ ...base, tier: '2k', balance: { paid: 4, free: 1 } })).toMatchObject({ kind: 'generate', pools: ['paid'] })
  })

  it('never splits a run: Get credits when no single pool covers it, with the paid credits still needed', () => {
    expect(ctaState({ ...base, cost: 6, balance: { paid: 4, free: 4 } })).toEqual({ kind: 'get-credits', cost: 6, needed: 2, count: 1 })
    expect(ctaState({ ...base, balance: { paid: 0, free: 0 } })).toMatchObject({ kind: 'get-credits', needed: 2 })
  })

  it('asks to wait when the concurrency limit is reached', () => {
    expect(ctaState({ ...base, running: 2 })).toEqual({ kind: 'wait', limit: 2 })
  })

  it('needs a finished upload before it generates', () => {
    expect(ctaState({ ...base, photo: 'none' }).kind).toBe('need-photo')
    expect(ctaState({ ...base, photo: 'uploading' }).kind).toBe('uploading')
    expect(ctaState({ ...base, copyMissing: true }).kind).toBe('need-copy')
  })

  it('greys a tier no pool covers; the tier rule stays for the pages that send no choice', () => {
    expect(canAfford({ paid: 3, free: 3 }, 4)).toBe(false)
    expect(canAfford({ paid: 0, free: 6 }, 6)).toBe(true)
    expect(canAfford({ paid: 6, free: 0 }, 6)).toBe(true)
    expect(canAffordAtTier({ paid: 0, free: 60 }, 6, '2k')).toBe(false)
    expect(canAffordAtTier({ paid: 60, free: 0 }, 6, '1k')).toBe(false)
  })
})

describe('ctaState: batch balance pre-check (T28)', () => {
  it('lets either pool pay a whole batch, never a mix', () => {
    expect(ctaState({ ...base, balance: { paid: 20, free: 0 }, count: 10 })).toEqual({ kind: 'generate', cost: 20, pools: ['paid'], count: 10 })
    expect(ctaState({ ...base, tier: '2k', balance: { paid: 0, free: 30 }, count: 10 })).toEqual({ kind: 'generate', cost: 20, pools: ['free'], count: 10 })
    // 12 paid + 12 free would cover 20 together, but a batch is one pool.
    expect(ctaState({ ...base, balance: { paid: 12, free: 12 }, count: 10 })).toEqual({ kind: 'get-credits', cost: 20, needed: 8, count: 10 })
  })

  it('shows the shortfall while the photos are still uploading', () => {
    expect(ctaState({ ...base, balance: { paid: 1, free: 0 }, count: 3, photo: 'uploading' })).toMatchObject({ kind: 'get-credits', needed: 5 })
  })

  it('does not wait on the concurrency limit: the batch queues behind running photos', () => {
    expect(ctaState({ ...base, balance: { paid: 20, free: 0 }, running: 2, count: 10 }).kind).toBe('generate')
  })

  // 「去水印：用付费积分重新生成」 (2026-11-22): free credits must not pay, or the new photo would be marked again.
  it('lets only paid credits pay when the run is to remove the watermark', () => {
    expect(ctaState({ ...base, paidOnly: true })).toMatchObject({ kind: 'get-credits', needed: 2 })
    expect(ctaState({ ...base, balance: { paid: 2, free: 6 }, paidOnly: true })).toMatchObject({ kind: 'generate', pools: ['paid'] })
  })
})
