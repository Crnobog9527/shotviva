import { NOTE_MAX_LENGTH, RESOLUTIONS, type Resolution } from '@/core/templates/output-options'

import type { CatalogueTemplate } from '../catalogue/catalogue-template'

// Each result of Batch create picks its own tier and its own note (Owner 2026-11-28). A batch is
// paid credits only, at every tier (Owner 2026-12-01, 2051), so every tier the template offers is
// offered: the tiers its model makes and the admin sells (template_image_options), never more.
export function batchTiers(template: Pick<CatalogueTemplate, 'imageOptions'>): Resolution[] {
  const sold = template.imageOptions?.resolutions ?? RESOLUTIONS
  return RESOLUTIONS.filter((tier) => sold.includes(tier))
}

// The wanted tier when the template offers it, else the nearest one it does (higher on a tie, so
// a 2K batch default lands on 4K before 1K). Null: the template offers nothing to a batch.
export function cellTier(wanted: Resolution, offered: readonly Resolution[]): Resolution | null {
  if (offered.includes(wanted)) return wanted
  const at = RESOLUTIONS.indexOf(wanted)
  const distance = (tier: Resolution) => Math.abs(RESOLUTIONS.indexOf(tier) - at) * 2 - (RESOLUTIONS.indexOf(tier) > at ? 1 : 0)
  return offered.reduce<Resolution | null>((best, tier) => (best === null || distance(tier) < distance(best) ? tier : best), null)
}

export type PaidCell = { credits: number; removed: boolean }

// What the kept cells cost: all of it from paid credits (a batch is paid credits only, 2051).
export const paidTotal = (cells: readonly PaidCell[]) => cells.reduce((sum, cell) => sum + (cell.removed ? 0 : cell.credits), 0)

// A note as the server will take it: trimmed, capped (ARCHITECTURE §4 inputs.note), blank = none.
export const cleanNote = (note: string) => note.trim().slice(0, NOTE_MAX_LENGTH)

// Writing one note into several results: "append" keeps what each one had and adds the new words
// on a new line (cut at the cap), "replace" swaps it. A result that had nothing just takes it.
export type NoteMode = 'append' | 'replace'
export function mergedNote(current: string, next: string, mode: NoteMode): string {
  const added = cleanNote(next)
  if (mode === 'replace' || !current.trim()) return added
  if (!added) return current
  return `${current.trim()}\n${added}`.slice(0, NOTE_MAX_LENGTH)
}
