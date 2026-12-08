import 'server-only'
import { readBatchBalance, type BatchBalance } from '@/core/org/pool-choice'

import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { MAX_BATCH_SIZE, readBalance } from '../../billing'
import type { CreditPool } from '../../billing/pools'
import { accountLimits } from '../account-limits'
import { AppError, OrgPromoLimitError } from '../../errors'
import { isOwnInputKey } from '../../storage'
import { allowedWebAspects, assertPricedTier, hasSlots, assertTemplateQuote, loadGenerationTemplate, validateGenerationInputs, type Template } from '../../templates'
import { generateBodySchema, toGenerationRequest } from '../generation-request'
import type { TemplateProvider } from '../provider'
import { assertBatchRoutes, BatchTemplateError, quoteBatchRoute } from './sale'
import { assertBatchAllowed } from './limits'
import { oldPagePool } from './cell-pool'
import { signCell } from './proof'

const cell = generateBodySchema.pick({ template_id: true, inputs: true, expected_credits: true, pool_choice: true }).extend({
  input_key: z.string().min(1).max(200), photo_name: z.string().trim().min(1).max(255),
})
export const preflightSchema = z.object({ cells: z.array(cell).min(1).max(MAX_BATCH_SIZE) })
type Selected = z.infer<typeof cell>

// The grid's own checks, and the one pool the batch uses; null: a page from before 2051 that sends
// no choice at all (each cell then takes the pool that page showed, see cellPools).
export function checkGrid(userId: string, cells: Selected[]): CreditPool | null {
  if (cells.some(c => !isOwnInputKey(userId, c.input_key))) throw new AppError('INVALID_INPUT', 'Unknown upload')
  if (new Set(cells.map(c => JSON.stringify([c.template_id, c.input_key]))).size !== cells.length) {
    throw new AppError('INVALID_INPUT', 'Duplicate grid cell')
  }
  // One size for the whole batch; each cell may pick its own tier (Owner 2026-11-28).
  if (new Set(cells.map(c => c.inputs.aspect_ratio ?? 'original')).size > 1) {
    throw new AppError('INVALID_INPUT', 'Use one aspect ratio across the batch')
  }
  // One pool per batch (2042). A batch never takes personal free credits (Owner 2026-12-01, 2051):
  // the free pool ('free' / 'promo') is an org member's promotion share only.
  if (cells.every(c => !c.pool_choice)) return null
  const pools = new Set(cells.map(choicePool))
  if (pools.size > 1) throw new AppError('INVALID_INPUT', 'Use one kind of credits across the batch')
  return [...pools][0]!
}

const choicePool = (c: Selected): CreditPool => (c.pool_choice === 'free' || c.pool_choice === 'promo' ? 'free' : 'paid')

// Each cell's pool: the batch's choice, or for a page from before 2051 (no choice at all) the pool it
// showed, as runGeneration will charge it (cell-pool.ts oldPagePool): a personal account's paid
// credits; an org member's 1K from the promotion share, 2K / 4K from the paid share (2036 mixed them).
export function cellPools(cells: readonly Selected[], pool: CreditPool | null, member: boolean): CreditPool[] {
  return cells.map(c => pool ?? (oldPagePool(member, c.inputs.resolution) === 'promo' ? 'free' : 'paid'))
}

// What each pool's cells cost against what the account can spend there (readBatchBalance). Only an
// active org member's batch may use the free pool (the org's promotion share).
export function assertCovered(cells: { pool: CreditPool; credits: number }[], spend: BatchBalance) {
  if (cells.some(c => c.pool === 'free') && !spend.member) throw new AppError('INVALID_INPUT', 'A batch is paid credits only')
  const need = { paid: 0, free: 0 }
  for (const c of cells) need[c.pool] += c.credits
  // Short only because of the member's monthly promotion cap (2056): say how much is left of it.
  if (need.free > spend.balance.free && spend.cap && need.free <= spend.cap.available) throw new OrgPromoLimitError(spend.cap.left)
  if (need.paid > spend.balance.paid || need.free > spend.balance.free) throw new AppError('CREDITS_INSUFFICIENT', 'Credits do not cover this batch')
}

function quote(userId: string, selected: Selected, template: Template, position: number,
  batch: { batch_id: string; batch_size: number; batch_templates: number }) {
  // A slot template is single-run only (§5.1e, 总控 2026-11-12): never part of a batch.
  if (hasSlots(template.fields)) throw new AppError('INVALID_INPUT', 'This template makes one image at a time')
  const resolution = selected.inputs.resolution ?? '1k'
  assertPricedTier(template.unpricedResolutions, resolution)
  const expected_credits = template.creditsCost[resolution]
  assertTemplateQuote(selected.expected_credits, expected_credits)
  const req = toGenerationRequest(userId, { ...selected, ...batch, expected_credits })
  const inputs = validateGenerationInputs(template.fields, { ...req, imageCount: 1, aspects: allowedWebAspects(template.imageOptions, resolution) })
  if (inputs.aspectRatio !== (req.aspectRatio ?? 'original')) throw new AppError('INVALID_INPUT', 'Select a supported batch aspect ratio')
  const names = { position, photo_name: selected.photo_name, template_name: template.name }
  return { toggles: JSON.stringify(inputs.toggles),
    price: { expected_credits, batch_cell: { ...names, signature: signCell(req, names) } } }
}

type Batch = { batch_id: string; batch_size: number; batch_templates: number }
type Selection = { selected: Selected; position: number }

// One template's cells: each quoted and signed, the same options for all its photos, and a route
// for every tier its cells use (they may differ, Owner 2026-11-28).
async function quoteTemplate(db: SupabaseClient, userId: string, id: string, selected: Selection[], batch: Batch, provider: TemplateProvider) {
  try {
    const loaded = await loadGenerationTemplate(db, id, 'web')
    const quotes = selected.map(c => quote(userId, c.selected, loaded.template, c.position, batch))
    if (new Set(quotes.map(q => q.toggles)).size > 1) {
      throw new AppError('INVALID_INPUT', 'Use the same options for each photo of a template')
    }
    const aspect = selected[0]!.selected.inputs.aspect_ratio ?? 'original'
    const tiers = [...new Set(selected.map(c => c.selected.inputs.resolution ?? '1k'))]
    const routes = await Promise.all(tiers.map(tier => quoteBatchRoute(provider, loaded, tier, aspect)))
    return { routes, quotes }
  } catch (error) {
    if (error instanceof AppError && error.code !== 'INTERNAL') {
      throw new BatchTemplateError(id, error.code === 'NOT_FOUND' ? undefined : error)
    }
    throw error
  }
}

export async function preflightBatch(db: SupabaseClient, userId: string, cells: Selected[], provider: TemplateProvider) {
  const ids = [...new Set(cells.map(c => c.template_id))]
  const limits = await accountLimits(db, userId)
  assertBatchAllowed(limits, cells.length, ids.length)
  const pool = checkGrid(userId, cells)
  const batch = { batch_id: randomUUID(), batch_size: cells.length, batch_templates: ids.length }
  const selections = cells.map((selected, i) => ({ selected, position: i + 1 }))
  const [groups, spend] = await Promise.all([
    Promise.all(ids.map(id => quoteTemplate(db, userId, id, selections.filter(c => c.selected.template_id === id), batch, provider))),
    readBalance(db, userId).then(own => readBatchBalance(db, userId, own)),
  ])
  await assertBatchRoutes(db, groups.flatMap(group => group.routes))
  const prices = groups.flatMap(group => group.quotes).map(q => q.price).sort((a, b) => a.batch_cell.position - b.batch_cell.position)
  const pools = cellPools(cells, pool, spend.member)
  assertCovered(prices.map((p, i) => ({ pool: pools[i]!, credits: p.expected_credits })), spend)
  const total_credits = prices.reduce((sum, c) => sum + c.expected_credits, 0)
  return { ...batch, total_credits, cells: prices }
}
