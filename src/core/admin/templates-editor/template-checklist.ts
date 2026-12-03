import { providerFloor, type ProviderFloors } from '@/core/templates/provider-pricing'
import { RESOLUTIONS } from '@/core/templates/output-options'
import { hasCompleteCoverSet } from '@/core/templates/cover-locales'
import { creditsBelowFloor, MISSING_COST, slotFloorFactor } from '@/core/templates/pricing'

import { describeBlockers, publishBlockers } from '../templates/publish-rules'
import type { AdminTemplate } from '../templates/types'

import { checklistCopy as copy } from './checklist-copy'
import { canFeature } from './featured-state'
import { TIER_LABEL } from './form-state'
import type { SectionId } from './layout-copy'

// The 缺项清单 (Owner 2026-12-03): what is still missing before a template can be sold, in the
// order the screens force. No rule is written here: price, cover and the publish refusals come
// from the same pure checks the server runs (publishBlockers, creditsBelowFloor,
// hasCompleteCoverSet); a state the page cannot know is 'unknown', never a guess.

export type CheckId = 'saved' | 'cover' | 'price' | 'sale' | 'active' | 'series' | 'featured'
export type CheckState = 'done' | 'todo' | 'unknown' | 'na'
// Where the button goes: a section of the editor, the save button, or back to the list row.
export type CheckTarget = { kind: 'section'; section: SectionId } | { kind: 'save' } | { kind: 'list' }
export type CheckItem = { id: CheckId; state: CheckState; optional: boolean; text: string; target: CheckTarget | null }

const REQUIRED: readonly CheckId[] = ['saved', 'cover', 'price', 'sale', 'active']

type Draft = Omit<CheckItem, 'id' | 'optional'>
const done = (): Draft => ({ state: 'done', text: '', target: null })
const todo = (text: string, target: CheckTarget): Draft => ({ state: 'todo', text, target })

function priceCheck(template: AdminTemplate, floors: ProviderFloors): Draft {
  const providerId = template.prompt?.providerId
  const floor = providerFloor(floors, providerId, template.id)
  const unpriced = template.unpricedResolutions ?? []
  const violations = creditsBelowFloor(template.quality, template.creditsCost, floor, unpriced, slotFloorFactor(template.fields))
  const target: CheckTarget = { kind: 'section', section: 'pricing' }
  if (RESOLUTIONS.every((resolution) => unpriced.includes(resolution))) return todo(copy.todoText.price, target)
  if (violations.some((v) => v.floor === MISSING_COST)) return { state: 'unknown', text: copy.unknownPrice, target }
  if (violations.length > 0) return todo(violations.map((v) => copy.belowFloor(TIER_LABEL[v.resolution], v.given, v.floor)).join('；'), target)
  const open = unpriced.map((resolution) => TIER_LABEL[resolution])
  return open.length > 0 ? { state: 'done', text: copy.unpriced(open.join('、')), target: null } : done()
}

function saleCheck(template: AdminTemplate): Draft {
  const target: CheckTarget = { kind: 'section', section: 'pricing' }
  if (template.saleEnabled === undefined) return { state: 'unknown', text: copy.unknownSale, target }
  return template.saleEnabled ? done() : todo(copy.todoText.sale, target)
}

function activeCheck(template: AdminTemplate, floors: ProviderFloors): Draft {
  if (template.isActive) return done()
  // Asked as if sale were open: the server stops at a closed sale before it looks at anything
  // else, which would hide a missing prompt or name until sale is turned on. The closed sale has
  // its own line above.
  const others = publishBlockers({ ...template, saleEnabled: true, hasPrompt: template.prompt !== null, providerId: template.prompt?.providerId }, floors)
  return todo(others.length > 0 ? `${copy.publishRefused(describeBlockers(others))}${copy.todoText.active}` : copy.todoText.active, { kind: 'list' })
}

function coverCheck(template: AdminTemplate): Draft {
  if (!template.visibleIn.includes('web')) return { state: 'na', text: copy.coverNotNeeded, target: null }
  return hasCompleteCoverSet(template) ? done() : todo(copy.todoText.cover, { kind: 'section', section: 'covers' })
}

function tailChecks(template: AdminTemplate): Pick<Record<CheckId, Draft>, 'series' | 'featured'> {
  return {
    series: template.seriesId ? done() : todo(copy.todoText.series, { kind: 'section', section: 'category' }),
    featured: template.featuredRank !== null ? done()
      : todo(canFeature(template) ? copy.todoText.featured : copy.todoText.featuredBlocked, { kind: 'list' }),
  }
}

// null: a template not saved yet, so only the first line can be acted on.
export function templateChecklist(template: AdminTemplate | null, floors: ProviderFloors): CheckItem[] {
  const first = todo(copy.todoText.saved, { kind: 'save' })
  const later = todo(copy.saveFirst, { kind: 'save' })
  const drafts: Record<CheckId, Draft> = template
    ? { saved: done(), cover: coverCheck(template), price: priceCheck(template, floors), sale: saleCheck(template), active: activeCheck(template, floors), ...tailChecks(template) }
    : { saved: first, cover: later, price: later, sale: later, active: later, series: later, featured: later }
  return (Object.keys(copy.labels) as CheckId[]).map((id) => ({ id, optional: !REQUIRED.includes(id), ...drafts[id] }))
}

// The required lines still not done (todo or unknown), for the list row's mark.
export const missingRequired = (items: readonly CheckItem[]): CheckItem[] =>
  items.filter((item) => !item.optional && (item.state === 'todo' || item.state === 'unknown'))
