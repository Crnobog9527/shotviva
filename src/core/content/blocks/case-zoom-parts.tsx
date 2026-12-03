'use client'

import { presizedSource } from '../../presized'
import { publicEnv } from '../../public-env'
import type { ZoomItem } from './case-zoom-group'

// Inline styles, so the public pages' stylesheet (inlined into every marketing page, budgeted by
// scripts/public-css-check.ts) carries none of the large view.
const ROUND = 999
const SWITCH = { display: 'flex', gap: 4, padding: 4, borderRadius: ROUND, background: 'rgb(255 255 255 / 0.12)', maxWidth: 'calc(100% - 56px)', overflowX: 'auto' } as const
const SIDE = { flex: 'none', minHeight: 36, padding: '0 14px', border: 0, borderRadius: ROUND, font: '600 14px/1 var(--font-sans)', cursor: 'pointer' } as const
const SIDE_ON = { ...SIDE, background: 'var(--primary)', color: 'var(--primary-foreground)' } as const
const SIDE_OFF = { ...SIDE, background: 'none', color: '#fff' } as const
const CLOSE = { flex: 'none', display: 'grid', placeItems: 'center', width: 44, height: 44, marginLeft: 'auto', padding: 0, border: 0, borderRadius: ROUND, background: 'rgb(255 255 255 / 0.14)', color: '#fff', cursor: 'pointer' } as const
// The height the photo may take: the screen less the bar, the caption and the margins.
const ROOM = 'calc(100dvh - 9.5rem)'

// The photos of the pair or demo, by their short names; the one on screen is pressed.
export function ZoomSwitch({ items, index, label, onPick }: { items: ZoomItem[]; index: number; label: string; onPick(index: number): void }) {
  return (
    <div role="group" aria-label={label} style={SWITCH}>
      {items.map((item, at) => (
        <button key={item.src} type="button" aria-pressed={at === index} style={at === index ? SIDE_ON : SIDE_OFF} onClick={() => onPick(at)}>
          {item.label}
        </button>
      ))}
    </div>
  )
}

export function ZoomClose({ label, onClose }: { label: string; onClose(): void }) {
  return (
    <button type="button" autoFocus aria-label={label} style={CLOSE} onClick={onClose}>
      <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  )
}

// The largest stored copy, which past the picture's own width is the full-size file (AVIF, with
// the WebP for browsers without it); the picture as it is when it has no stored copies.
const FULL = 1600

function fullSources(src: string): { avif: string | null; webp: string } {
  const sized = presizedSource(src, { origin: publicEnv.NEXT_PUBLIC_PRESIZED_IMAGES_URL, assetsBase: publicEnv.NEXT_PUBLIC_ASSETS_BASE_URL })
  return sized ? { avif: sized(FULL, 'avif'), webp: sized(FULL, 'webp') } : { avif: null, webp: src }
}

// The whole photo, uncropped, as large as the screen allows. The copy already on the page is
// painted under it, so the view is filled at once and sharpens when the full file arrives;
// `drop` is how far a pull-down has moved it.
export function ZoomPicture({ item, drop }: { item: ZoomItem; drop: number }) {
  const { avif, webp } = fullSources(item.src)
  const ratio = item.ratio ?? undefined
  const style = {
    display: 'block',
    width: ratio ? `min(100%, calc(${ROOM} * ${ratio}))` : 'auto',
    maxWidth: '100%',
    maxHeight: ROOM,
    height: 'auto',
    aspectRatio: ratio,
    objectFit: 'contain',
    borderRadius: 12,
    // White under it, as on the page (white-ground-image.tsx): a cut-out reads as white, not black.
    background: item.thumb ? `center / contain no-repeat url("${item.thumb}") #fff` : '#fff',
    translate: drop ? `0 ${drop}px` : undefined,
    opacity: drop ? Math.max(0.4, 1 - drop / 400) : undefined,
    touchAction: 'pinch-zoom',
    userSelect: 'none',
  } as const
  return (
    <picture key={item.src}>
      {avif ? <source type="image/avif" srcSet={avif} /> : null}
      <img src={webp} alt={item.alt} decoding="async" draggable={false} style={style} />
    </picture>
  )
}
