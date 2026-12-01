import { createHmac } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

import { BATCH_SIZE_CEILING, limitsFor } from '../../billing/tier-limits'
import type { GenerationRequest } from '../generation-request'
import { archiveFilename } from './archive'
import { assertBatchAllowed } from './limits'
import { isBatchCell, oldPagePool, withBatchCellPool } from './cell-pool'
import { assertCovered, cellPools, checkGrid, preflightSchema } from './preflight'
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
  it('reads the batch\'s one choice, and none at all as an older page', () => {
    expect(checkGrid(user, cells('paid'))).toBe('paid')
    expect(checkGrid(user, cells('promo'))).toBe('free')
    expect(checkGrid(user, cells('free'))).toBe('free')
    expect(checkGrid(user, cells(undefined, '1k'))).toBeNull()
  })
  it('refuses a batch that mixes pools, or mixes a choice with none', () => {
    const [a, b] = [cells('paid')[0]!, cells('promo')[1]!]
    expect(() => checkGrid(user, [a, b])).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
    expect(() => checkGrid(user, [cells('promo')[0]!, cells(undefined)[1]!])).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
  })
  // An older page's cells take the pool it showed: personal paid; a member's 1K promotion, 2K paid.
  it('prices an older page\'s cells by the pool it showed', () => {
    const old = [...cells(undefined, '1k').slice(0, 1), ...cells(undefined, '2k').slice(1)]
    expect(cellPools(old, null, false)).toEqual(['paid', 'paid'])
    expect(cellPools(old, null, true)).toEqual(['free', 'paid'])
    expect(cellPools(old, 'free', true)).toEqual(['free', 'free'])
  })
  const at = (pool: 'paid' | 'free') => [{ pool, credits: 10 }, { pool, credits: 10 }]
  it('counts a personal batch against paid credits, and refuses its free pool', () => {
    const personal = { balance: { paid: 20, free: 0 }, member: false }
    expect(() => assertCovered(at('paid'), personal)).not.toThrow()
    expect(() => assertCovered(at('paid'), { ...personal, balance: { paid: 19, free: 500 } })).toThrow(expect.objectContaining({ code: 'CREDITS_INSUFFICIENT' }))
    expect(() => assertCovered(at('free'), { ...personal, balance: { paid: 0, free: 500 } })).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
  })
  it('counts a member\'s cells against each share they use', () => {
    const member = { balance: { paid: 19, free: 20 }, member: true }
    expect(() => assertCovered(at('free'), member)).not.toThrow()
    expect(() => assertCovered(at('paid'), member)).toThrow(expect.objectContaining({ code: 'CREDITS_INSUFFICIENT' }))
    expect(() => assertCovered([{ pool: 'free', credits: 10 }, { pool: 'paid', credits: 19 }], member)).not.toThrow()
  })
})

// Phase one of 2051: runGeneration's guard (cell-pool.ts). The DB paths are in tests/db.
describe('a batch cell\'s pool in runGeneration', () => {
  const noDb = {} as Parameters<typeof withBatchCellPool>[0]
  const req: GenerationRequest = { userId: 'u', source: 'web', templateId: 't', batchId: 'b', batchSize: 2 }
  it('leaves a paid choice and anything that is not a batch cell alone', async () => {
    expect(await withBatchCellPool(noDb, { ...req, poolChoice: 'paid' })).toMatchObject({ poolChoice: 'paid' })
    const single = { userId: 'u', source: 'web', templateId: 't', poolChoice: 'free' } as const
    expect(await withBatchCellPool(noDb, single)).toBe(single)
    expect(isBatchCell({ source: 'web', batchSize: 3 })).toBe(true)
    expect(isBatchCell({ source: 'graylum', batchSize: 3 })).toBe(false)
  })
  // An old page's cell without a choice gets the pool that page showed (1996 / 2036).
  it('maps a missing choice to the pool an old page showed', () => {
    expect(oldPagePool(false, '1k')).toBe('paid')
    expect(oldPagePool(true, '1k')).toBe('promo')
    expect(oldPagePool(true, undefined)).toBe('promo')
    expect(oldPagePool(true, '2k')).toBe('paid')
    expect(oldPagePool(true, '4k')).toBe('paid')
  })
})
