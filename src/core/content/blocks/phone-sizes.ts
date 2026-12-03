// next/image fetches the srcset width for the slot the `sizes` attribute names times the device
// pixel ratio, so a 3× phone (most phones in mainland China) fetched 3× pictures: a public card
// half a 390 px row asked for the 640 w file. From mainland China, where the site moves a few KB/s,
// those bytes kept most of /zh's 130 pictures from loading at all (2026-11-12). On phones the
// public pages name 58% of the real width instead, so a 3× phone fetches about 2×: for a half-row
// card (50vw → 29vw) every phone up to 430 px wide lands on the 384 w file instead of 640 w, about
// half the bytes (two thirds was not enough: 33vw × 3 on a 390 px phone is 386 px, just over 384,
// and the browser took 640). Tablet and desktop stay exact.
const PHONE_PERCENT = 58

export function phoneSlot(viewportWidths: number): string {
  return `${Math.round((viewportWidths * PHONE_PERCENT) / 100)}vw`
}

// The phone entry of a marketing picture's `sizes`: 58% only on a 3× phone, the real width on a
// 1× or 2× one. Naming 58% on every phone left a 2× phone at about 1.2 pixels per CSS pixel, and
// the landing pages' case photos looked soft on an iPhone-width 2× screen (Owner 2026-12-03); the
// app's covers made the same split on 2026-11-24 (modules/image/catalogue/cover-sizes.ts).
const PHONE_3X = '(min-resolution: 2.5dppx)'
export const phoneSizes = (viewportWidths: number) => `${PHONE_3X} ${phoneSlot(viewportWidths)}, ${viewportWidths}vw`

// The plates of the case pairs are 4:5 boxes the picture fills (object-fit: cover).
export const PLATE_RATIO = 4 / 5

const LENGTH = /(\d+(?:\.\d+)?)(px|vw)\s*$/

// `sizes` with every slot length multiplied by `factor` (media conditions untouched).
export function scaleSizes(sizes: string, factor: number): string {
  if (!(factor > 1)) return sizes
  return sizes
    .split(',')
    .map((entry) => entry.replace(LENGTH, (_, value: string, unit: string) => `${Math.round(Number(value) * factor)}${unit}`))
    .join(',')
}

// `sizes` names the box, but a picture wider than its box is drawn at the box's height and
// cropped at the sides, so its drawn width is the box's times (picture ratio ÷ box ratio). The
// hotel pairs are 16:9 photos in 4:5 plates: drawn 2.2 times the plate's width, so the file the
// plain slot picked was upscaled about 2× (/hospitality-photography, 2026-12-03). A picture as
// tall as the box or taller fills it by width and keeps the slot as it is.
export function coverSizes(sizes: string, image: { width: number; height: number }, boxRatio = PLATE_RATIO): string {
  if (!(image.width > 0 && image.height > 0)) return sizes
  return scaleSizes(sizes, image.width / image.height / boxRatio)
}
