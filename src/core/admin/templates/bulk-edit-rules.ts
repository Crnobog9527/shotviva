import { hasCompleteCoverSet } from '@/core/templates/cover-locales'
import { EDIT_TEMPLATE_ID } from '@/core/templates/edit-params'
import { RESOLUTIONS, type Resolution } from '@/core/templates/output-options'
import { MISSING_COST, floorGuidance, providerFloor, type ProviderFloors } from '@/core/templates/provider-pricing'
import { creditsBelowFloor, slotFloorFactor, worstMargin, type CreditsCost, type TemplateQuality } from '@/core/templates/pricing'
import type { TemplateSurface } from '@/core/templates/schema'
import type { Template } from '@/core/templates/types'

// Batch edit (T79, ARCHITECTURE §10 「模板批量编辑」): what one save changes, and which ticked
// templates it would leave below the price floor or half-ready on the web. Pure, so the dialog
// shows the same verdict before saving as the five-argument admin_bulk_edit_templates RPC.

export type BulkEditPatch = {
  providerId?: string | null
  // Only the tiers that change; the rest keep each template's own price.
  creditsCost?: Partial<CreditsCost>
  // Tiers to stop offering (closed for sale, like a blank price in the editor). A tier given a
  // price above is opened instead, so the two never name the same tier.
  closeResolutions?: Resolution[]
  visibleIn?: TemplateSurface[]
  quality?: TemplateQuality
  // A template_categories key (T75), never a system category.
  categoryKey?: string
}

export type BulkEditFailure =
  | { id: string; name: string; reason: 'below_floor'; resolution: Resolution; floor: number; given: number }
  | { id: string; name: string; reason: 'model'; detail: string }
  | { id: string; name: string; reason: 'web_incomplete' | 'not_found' | 'system' | 'no_tier' }

export type BulkEditOutcome = { changed: number; failures: BulkEditFailure[] }

export type BulkEditCandidate = Pick<
  Template,
  'id' | 'name' | 'quality' | 'creditsCost' | 'unpricedResolutions' | 'visibleIn' | 'isActive' | 'description' | 'coverBeforeUrl' | 'coverAfterUrl' | 'coverLocales'
> & { category?: string; categoryInfo?: { isSystem: boolean }; prompt?: { providerId: string | null } | null; fields?: { images: { slots?: readonly unknown[] } } }

// The built-in templates: photo edit has its own page, and the partner API's free-prompt
// `freeform` must not pick up a web template's prices, entry points or category from a 「全选」.
// T75 puts both in system categories; the ids are kept too, as the RPC does. The dialog leaves them
// out; the SQL function refuses them as `system`.
export const BULK_EDIT_SYSTEM_IDS: ReadonlySet<string> = new Set([EDIT_TEMPLATE_ID, 'freeform'])
export const isBulkEditable = (template: { id: string; categoryInfo?: { isSystem: boolean }; prompt?: { providerId: string | null } | null }) =>
  !BULK_EDIT_SYSTEM_IDS.has(template.id) && template.categoryInfo?.isSystem !== true

const RESOLUTION_LABEL: Record<Resolution, string> = { '1k': '1K', '2k': '2K', '4k': '4K' }

export const isEmptyPatch = (patch: BulkEditPatch) =>
  Object.keys(patch.creditsCost ?? {}).length === 0 && !patch.closeResolutions?.length && !patch.visibleIn && !patch.quality && !patch.categoryKey && patch.providerId === undefined

const blank = (text: string | null) => !text || text.trim() === ''

// A live template newly put on the web must already have what a web card shows (T60 rules).
function webIncomplete(template: BulkEditCandidate, visibleIn: readonly TemplateSurface[]): boolean {
  if (!template.isActive || template.visibleIn.includes('web') || !visibleIn.includes('web')) return false
  return blank(template.description) || !hasCompleteCoverSet(template)
}

function candidatePricing(template: BulkEditCandidate, patch: BulkEditPatch, floor: ProviderFloors) {
  const quality = patch.quality ?? template.quality
  const visibleIn = patch.visibleIn ?? template.visibleIn
  const route = patch.providerId === undefined ? template.prompt?.providerId : patch.providerId
  const prices = providerFloor(floor, route, template.id)
  const previous = providerFloor(floor, template.prompt?.providerId, template.id)
  const unpriced = template.unpricedResolutions ?? RESOLUTIONS.filter(tier => previous.resolutions && !previous.resolutions.includes(tier))
  const kept = unpriced.filter(tier => patch.creditsCost?.[tier] === undefined)
  return { quality, visibleIn, prices, before: unpriced, unpriced: RESOLUTIONS.filter(tier => kept.includes(tier) || patch.closeResolutions?.includes(tier)) }
}

// Each template as it would be after the edit, checked against the floor of its (possibly new)
// quality. Empty means the batch may be saved.
export function bulkEditFailures(
  templates: readonly BulkEditCandidate[],
  patch: BulkEditPatch,
  floor: ProviderFloors,
): BulkEditFailure[] {
  return templates.flatMap((template): BulkEditFailure[] => {
    if (!isBulkEditable(template)) return [{ id: template.id, name: template.name, reason: 'system' }]
    const { quality, visibleIn, prices, unpriced } = candidatePricing(template, patch, floor)
    const cost = { ...template.creditsCost, ...patch.creditsCost }
    const { id, name } = template
    const low = creditsBelowFloor(quality, cost, prices, unpriced, slotFloorFactor(template.fields))
      .map(v => ({ id, name, reason: 'below_floor' as const, ...v }))
    const web = webIncomplete(template, visibleIn)
    // At least one tier stays on offer (the editor's 「提供」 rule).
    // Counted against the resulting model: a priced tier it cannot make offers nothing.
    const open = (prices.resolutions ?? RESOLUTIONS).filter(tier => !unpriced.includes(tier))
    const none = patch.closeResolutions?.length && open.length === 0 ? [{ id, name, reason: 'no_tier' as const }] : []
    return [...low, ...none, ...(web ? [{ id, name, reason: 'web_incomplete' as const }] : [])]
  })
}

export type BulkMarginWarning = { id: string; name: string; resolution: Resolution; margin: number; target: number }

// 1568: tiers the edit leaves at or above the floor but under the advisory margin target. A
// warning only: the batch still saves.
export function bulkMarginWarnings(templates: readonly BulkEditCandidate[], patch: BulkEditPatch, floor: ProviderFloors): BulkMarginWarning[] {
  return templates.flatMap(template => {
    if (!isBulkEditable(template)) return []
    const { quality, prices, unpriced } = candidatePricing(template, patch, floor)
    const cost = { ...template.creditsCost, ...patch.creditsCost }
    return RESOLUTIONS.flatMap(resolution => {
      if (unpriced.includes(resolution) || prices.resolutions?.includes(resolution) === false) return []
      const m = worstMargin(prices, quality, resolution, cost[resolution], slotFloorFactor(template.fields))
      return m?.low && m.margin >= 0 ? [{ id: template.id, name: template.name, resolution, margin: m.margin, target: m.target }] : []
    })
  })
}

export type BulkPriceTier = {
  resolution: Resolution
  // null: not on offer (before) or stopped by this edit (after).
  before: number | null
  after: number | null
  // Set when the new price is under the floor: how far, by the same floor function that refuses the save.
  short?: { floor: number; by: number }
}
export type BulkPriceRow = { id: string; name: string; tiers: BulkPriceTier[]; changed: boolean }

// The confirm step's before -> after (Owner 2026-12-03): every ticked template's three tier
// prices now and after the edit, and which new price falls under the floor. Same inputs and the
// same floor check as bulkEditFailures, so the marks and the refusal can never disagree.
export function bulkPriceRows(templates: readonly BulkEditCandidate[], patch: BulkEditPatch, floor: ProviderFloors): BulkPriceRow[] {
  return templates.filter(isBulkEditable).map((template) => {
    // `before`: the tiers not on sale now, by the same legacy fallback as the after side.
    const { quality, prices, unpriced, before } = candidatePricing(template, patch, floor)
    const cost = { ...template.creditsCost, ...patch.creditsCost }
    const low = creditsBelowFloor(quality, cost, prices, unpriced, slotFloorFactor(template.fields))
    const tiers = RESOLUTIONS.map((resolution): BulkPriceTier => {
      const violation = low.find((v) => v.resolution === resolution)
      return {
        resolution,
        before: before.includes(resolution) ? null : template.creditsCost[resolution],
        after: unpriced.includes(resolution) ? null : cost[resolution],
        ...(violation && violation.floor !== MISSING_COST ? { short: { floor: violation.floor, by: violation.floor - violation.given } } : {}),
      }
    })
    return { id: template.id, name: template.name, tiers, changed: tiers.some((tier) => tier.before !== tier.after) }
  })
}

export function describeFailure(failure: BulkEditFailure): string {
  switch (failure.reason) {
    case 'below_floor':
      if (failure.floor === MISSING_COST) return `${RESOLUTION_LABEL[failure.resolution]}：${floorGuidance(failure.floor)}`
      return `${RESOLUTION_LABEL[failure.resolution]} ${failure.given} 低于下限 ${failure.floor}（差 ${failure.floor - failure.given}）`
    case 'model': return failure.detail
    case 'web_incomplete':
      return '已上架，缺英文说明或前后对比封面，不能加到站内'
    case 'no_tier':
      return '会停售全部清晰度，至少要留一档'
    case 'system':
      return '系统模板（作品编辑 / 伙伴自由生成），不参与批量编辑'
    case 'not_found':
      return '模板不存在（可能已被删除），请刷新页面'
  }
}

function tierLines(patch: BulkEditPatch): string[] {
  const tiers = RESOLUTIONS.filter((resolution) => patch.creditsCost?.[resolution] !== undefined)
  const closed = patch.closeResolutions ?? []
  return [
    ...(tiers.length > 0 ? [`积分：${tiers.map((r) => `${RESOLUTION_LABEL[r]} → ${patch.creditsCost?.[r]}`).join('，')}`] : []),
    ...(closed.length > 0 ? [`停售：${closed.map((r) => RESOLUTION_LABEL[r]).join('，')}`] : []),
  ]
}

// The confirm step's list of what changes, in the editor's own words.
export function describePatch(patch: BulkEditPatch, categoryName: (key: string) => string = (key) => key, modelName = (id: string) => id): string[] {
  const lines: string[] = []
  lines.push(...tierLines(patch))
  if (patch.visibleIn) {
    const label = { web: '站内', partner: '伙伴' } as const
    lines.push(`展示入口 → ${patch.visibleIn.map((surface) => label[surface]).join(' + ')}`)
  }
  if (patch.quality) lines.push(`出图质量 → ${patch.quality}`)
  if (patch.providerId !== undefined) lines.push(`出图模型 → ${patch.providerId ? modelName(patch.providerId) : '默认（跟随在用供应商）'}`)
  if (patch.categoryKey) lines.push(`分类 → ${categoryName(patch.categoryKey)}`)
  return lines
}
