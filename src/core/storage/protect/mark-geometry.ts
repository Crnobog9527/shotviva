import { SAMPLE_MAX_EDGE, type WorkMark } from '../rules'

// Where the free-work marks go (Owner 2026-11-29, ARCHITECTURE §6.2「免费作品保护」). Everything is
// a share of the picture, so the look is the same at any aspect ratio and any size:
//   - corner (a personal free work): "Made with Shotviva" in the bottom-right corner, its font
//     2.4% of the width, 70% opacity, at the full size of the work;
//   - sample (an org promotion work): the long edge at most 1600 px; the bottom-right label
//     「样片 · 未授权商用」 / "Sample · Not licensed for commercial use", its first line 3.2% of
//     the width; one centre mark 46% of the width wide at 14% opacity.
// Pure numbers: visible-mark.ts draws them; the tests check them at several shapes.

export const CORNER_FONT_RATIO = 0.024
export const CORNER_OPACITY = 0.7
export const LABEL_FONT_RATIO = 0.032
export const CENTRE_WIDTH_RATIO = 0.46
export const CENTRE_OPACITY = 0.14
const MAX_WIDTH_RATIO = 0.92
const MARGIN_RATIO = 0.025

export { SAMPLE_MAX_EDGE }

export type Size = { width: number; height: number }
type Placement = Size & { left: number; top: number }

// A corner bitmap drawn at `bitmap.font` px, scaled so that line is `ratio` of the picture width
// (shrunk only if the whole bitmap would pass 92% of the width), set in the bottom-right corner.
export function cornerPlacement(size: Size, bitmap: Size & { font: number }, ratio: number): Placement {
  const wanted = (size.width * ratio) / bitmap.font
  const scale = Math.min(wanted, (size.width * MAX_WIDTH_RATIO) / bitmap.width)
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const margin = Math.round(Math.min(size.width, size.height) * MARGIN_RATIO)
  return { width, height, left: Math.max(0, size.width - width - margin), top: Math.max(0, size.height - height - margin) }
}

// The sample's centre mark: 46% of the width (and never taller than 40% of the height), centred.
export function centrePlacement(size: Size, bitmap: Size): Placement {
  const scale = Math.min((size.width * CENTRE_WIDTH_RATIO) / bitmap.width, (size.height * 0.4) / bitmap.height)
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  return { width, height, left: Math.round((size.width - width) / 2), top: Math.round((size.height - height) / 2) }
}

export type SizeRule =
  // Downloads, display and shared copies: the whole picture (a sample's long edge capped).
  | { kind: 'full' }
  // The gallery: this width (never up).
  | { kind: 'width'; width: number }
  // Owner lists: the short edge to this (never up).
  | { kind: 'short-edge'; shortEdge: number }

// The size a free copy is drawn at: never larger than the original, the aspect ratio kept, and a
// sample's long edge never past SAMPLE_MAX_EDGE. A corner copy is as large as the work itself.
export function freeCopySize(original: Size, rule: SizeRule, mark: WorkMark): Size {
  let scale = 1
  if (rule.kind === 'width') scale = Math.min(1, rule.width / original.width)
  if (rule.kind === 'short-edge') scale = Math.min(1, rule.shortEdge / Math.min(original.width, original.height))
  if (mark === 'sample') scale = Math.min(scale, SAMPLE_MAX_EDGE / Math.max(original.width, original.height))
  return { width: Math.max(1, Math.round(original.width * scale)), height: Math.max(1, Math.round(original.height * scale)) }
}
