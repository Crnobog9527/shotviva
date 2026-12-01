import { createHmac } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

import { BATCH_SIZE_CEILING, limitsFor } from '../../billing/tier-limits'
import type { GenerationRequest } from '../generation-request'
import { archiveFilename } from './archive'
import { assertBatchAllowed } from './limits'
import { isBatchCell, withBatchCellPool } from './cell-pool'
import { assertCovered, checkGrid, preflightSchema } from './preflight'
import { newInputKey } from '../../storage'
import { signCell, assertBatchProof } from './proof'

vi.mock('../../env', () => ({ serverEnv: () => ({ SUPABASE_SERVICE_ROLE_KEY: 'unit-test' }) }))

// What effective_limits() gives an account outside any org.
const tierLimits = (tier: 'starter' | 'pro' | 'max') => ({ batchMax: limitsFor(tier).batchMax, multiTemplateMax: tier === 'max' ? 5 : 1 })

describe('batch admission', () => {
  it.each(['starter', 'pro'] as const)('opens Max for %s', tier => {
    expect(() => assertBatchAllowed(tierLimits(tier), 2, 2)).toThrow(expect.objectContaining({ requiredTier: 'max' }))
  })
  it('limits both dimensions', () => {
    expect(() => assertBatchAllowed(tierLimits('max'), 30, 5)).not.toThrow()
    expect(() => assertBatchAllowed(tierLimits('max'), 31, 1)).toThrow()
    expect(() => assertBatchAllowed(tierLimits('max'), 6, 6)).toThrow()
    const cell = { input_key: 'x', template_id: 't', photo_name: 'a' }
    expect(preflightSchema.safeParse({ cells: Array(BATCH_SIZE_CEILING + 1).fill(cell) }).success).toBe(false)
  })
  it('lets an org lift a Starter member past their tier without the paywall', () => {
    const org = { batchMax: 30, multiTemplateMax: 5 }
    expect(() => assertBatchAllowed(org, 30, 5)).not.toThrow()
    expect(() => assertBatchAllowed(org, 31, 1)).toThrow(expect.objectContaining({ requiredTier: 'max' }))
    expect(() => assertBatchAllowed({ batchMax: 12, multiTemplateMax: 1 }, 12, 2)).toThrow(expect.objectContaining({ requiredTier: 'max' }))
  })
  it('binds permissions, quote and options to the signed selection', () => {
    const req: GenerationRequest = { userId: 'u', source: 'web', templateId: 'a', inputKey: 'photo',
      batchId: 'batch', batchSize: 6, batchTemplates: 2, expectedCredits: 35, toggles: { replate: true } }
    const names = { position: 1, photo_name: 'Photo', template_name: 'Template' }
    const signed = { ...req, batchCell: { ...names, signature: signCell(req, names) } }
    expect(() => assertBatchProof(signed)).not.toThrow()
    for (const changes of [{ userId: 'v' }, { batchId: 'other' }, { templateId: 'b' }, { batchSize: 1 }, { batchTemplates: 1 },
      { expectedCredits: 1 }, { inputKey: 'another' }, { toggles: {} }, { batchCell: { ...signed.batchCell, position: 2 } }]) {
      expect(() => assertBatchProof({ ...signed, ...changes })).toThrow()
    }
  })
  it('verifies a 4K cell signed before the rename (as 3k), and tells the tiers apart', () => {
    const req: GenerationRequest = { userId: 'u', source: 'web', templateId: 'a', inputKey: 'photo', resolution: '4k',
      aspectRatio: '1:1', batchId: 'batch', batchSize: 2, batchTemplates: 1, expectedCredits: 12 }
    const names = { position: 1, photo_name: 'Photo', template_name: 'Template' }
    // The payload the code before the 4K rename signed for the same cell.
    const old = createHmac('sha256', 'unit-test').update('shotviva.batch.cell.v1\0').update(JSON.stringify(['u', 'batch', 2, 1, 1,
      'Photo', 'Template', 'a', 'photo', 12, '3k', '1:1', [], [], [], undefined])).digest('hex')
    expect(signCell(req, names)).toBe(old)
    expect(() => assertBatchProof({ ...req, batchCell: { ...names, signature: old } })).not.toThrow()
    expect(signCell({ ...req, resolution: '2k' }, names)).not.toBe(old)
  })
  it('keeps names in a single ZIP entry and preserves readable Unicode', () => {
    expect(archiveFilename('../../菜品.JPEG', '样板/一', 2)).toBe('_菜品_样板_一_2.png')
  })
})

// A batch never takes personal free credits (Owner 2026-12-01, migration 2051): paid credits at
// every tier, or, for an active org member, the org's promotion share; one pool per batch.
describe('the batch preflight\'s pools', () => {
  const user = '00000000-0000-4000-8000-000000000001'
  const cells = (pool_choice?: 'paid' | 'free' | 'promo', resolution: '1k' | '2k' = '1k') => [0, 1].map(i => ({
    template_id: 't', input_key: newInputKey(user, 'image/jpeg'), photo_name: `p${i}.jpg`,
    inputs: { resolution, aspect_ratio: '1:1' as const }, ...(pool_choice ? { pool_choice } : {}),
  }))
  it('reads a paid choice, and no choice (an older page), as the paid pool at 1K as at 2K', () => {
    expect(checkGrid(user, cells('paid'))).toBe('paid')
    expect(checkGrid(user, cells(undefined, '1k'))).toBe('paid')
    expect(checkGrid(user, cells(undefined, '2k'))).toBe('paid')
    expect(checkGrid(user, cells('promo'))).toBe('free')
    expect(checkGrid(user, cells('free'))).toBe('free')
  })
  it('refuses a batch that mixes pools', () => {
    const [a, b] = [cells('paid')[0]!, cells('promo')[1]!]
    expect(() => checkGrid(user, [a, b])).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
  })
  const quotes = [{ price: { expected_credits: 10 } }, { price: { expected_credits: 10 } }]
  it('counts a personal batch against paid credits, and refuses its free pool', () => {
    const personal = { balance: { paid: 20, free: 0 }, member: false }
    expect(() => assertCovered(quotes, personal, 'paid')).not.toThrow()
    expect(() => assertCovered(quotes, { ...personal, balance: { paid: 19, free: 500 } }, 'paid')).toThrow(expect.objectContaining({ code: 'CREDITS_INSUFFICIENT' }))
    expect(() => assertCovered(quotes, { ...personal, balance: { paid: 0, free: 500 } }, 'free')).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
  })
  it('counts a member\'s batch against the chosen org share only', () => {
    const member = { balance: { paid: 19, free: 20 }, member: true }
    expect(() => assertCovered(quotes, member, 'free')).not.toThrow()
    expect(() => assertCovered(quotes, member, 'paid')).toThrow(expect.objectContaining({ code: 'CREDITS_INSUFFICIENT' }))
  })
})

// Phase one of 2051: runGeneration's guard (cell-pool.ts). The DB paths are in tests/db.
describe('a batch cell\'s pool in runGeneration', () => {
  const noDb = {} as Parameters<typeof withBatchCellPool>[0]
  const req: GenerationRequest = { userId: 'u', source: 'web', templateId: 't', batchId: 'b', batchSize: 2 }
  it('sets a missing choice to paid on a batch cell, and leaves anything else alone', async () => {
    expect(await withBatchCellPool(noDb, req)).toMatchObject({ poolChoice: 'paid' })
    expect(await withBatchCellPool(noDb, { ...req, poolChoice: 'paid' })).toMatchObject({ poolChoice: 'paid' })
    const single = { userId: 'u', source: 'web', templateId: 't', poolChoice: 'free' } as const
    expect(await withBatchCellPool(noDb, single)).toBe(single)
    expect(isBatchCell({ source: 'web', batchSize: 3 })).toBe(true)
    expect(isBatchCell({ source: 'graylum', batchSize: 3 })).toBe(false)
  })
})
