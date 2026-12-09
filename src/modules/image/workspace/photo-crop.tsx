'use client'

/* eslint-disable @next/next/no-img-element -- local object URL of the picked photo */
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type PointerEvent } from 'react'

import { REPLAY_BLOCK_CLASS } from '@/core/analytics/browser'

import { clampZoom, cropRect, isWholePhoto, maxZoomFor, panCentre, photoPlacement, type Centre } from './crop-math'
import { cropPhoto } from './crop-photo'

type Props = { url: string; name?: string; onDone(file: File | null): void; onCancel(): void }
type Size = { width: number; height: number }

// The crop step (Owner 2026-12-09): a photo of a whole table or a full tray makes the model copy
// the table or the tray. The user zooms in on one serving or a few pieces: drag to move, the
// slider, the wheel or a pinch to zoom. The frame keeps the photo's own ratio and never gets
// smaller than MIN_CROP_EDGE. "Use this part" hands the cut-out back as a new file; at zoom 1
// nothing changes and no second upload starts. Loaded on demand (photo-card.tsx).
export default function PhotoCrop({ url, name, onDone, onCancel }: Props) {
  const t = useTranslations('app.workspace.crop')
  const frame = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<number | null>(null)
  const [size, setSize] = useState<Size | null>(null)
  const max = size ? maxZoomFor(size.width, size.height) : 1
  const [rawZoom, setZoom] = useState(1.5)
  const zoom = clampZoom(rawZoom, max)
  const [centre, setCentre] = useState<Centre>({ x: 0.5, y: 0.5 })
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const place = photoPlacement(zoom, centre)
  useWheelZoom(frame, max, setZoom)

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    pinch.current = spread(pointers.current)
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const last = pointers.current.get(event.pointerId)
    const box = frame.current?.getBoundingClientRect()
    if (!last || !box) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size >= 2) {
      const now = spread(pointers.current)
      if (pinch.current && now) setZoom(clampZoom(zoom * (now / pinch.current), max))
      pinch.current = now
      return
    }
    setCentre((value) => panCentre(value, zoom, event.clientX - last.x, event.clientY - last.y, box.width, box.height))
  }
  const up = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    pinch.current = spread(pointers.current)
  }
  const confirm = async () => {
    if (!size || isWholePhoto(zoom)) return onDone(null)
    setBusy(true)
    setFailed(false)
    try {
      onDone(await cropPhoto(url, cropRect(size.width, size.height, zoom, centre), name ?? 'photo.jpg'))
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <div className="hairline-lit mt-3 rounded-panel bg-card p-3" role="group" aria-label={t('title')} aria-busy={busy}>
      <p className="text-body leading-[1.3] font-semibold">{t('title')}</p>
      <p className="mt-1 text-caption leading-[1.4] text-muted-foreground">{t('help')}</p>
      <div
        ref={frame}
        className="relative mx-auto mt-3 max-h-[60vh] w-full cursor-grab touch-none overflow-hidden rounded-inner bg-muted select-none"
        style={{ aspectRatio: size ? size.width / size.height : undefined, maxWidth: size ? `calc(60vh * ${size.width / size.height})` : undefined }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <img
          src={url}
          alt={t('title')}
          draggable={false}
          onLoad={(event) => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
          className={`${REPLAY_BLOCK_CLASS} pointer-events-none absolute max-w-none`}
          style={{ width: `${place.size}%`, height: `${place.size}%`, left: `${place.left}%`, top: `${place.top}%` }}
        />
      </div>
      <label className="mt-3 flex items-center gap-3 text-caption text-muted-foreground">
        {t('zoom')}
        <input
          type="range"
          min={1}
          max={max}
          step={0.05}
          value={zoom}
          disabled={max <= 1}
          onChange={(event) => setZoom(clampZoom(Number(event.currentTarget.value), max))}
          className="flex-1 accent-primary"
        />
      </label>
      {failed ? <p role="alert" className="mt-2 text-caption text-destructive">{t('failed')}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy || size === null} onClick={confirm} className="press inline-flex min-h-10 items-center rounded-full bg-primary px-4 text-caption font-semibold text-primary-foreground disabled:opacity-50">
          {t('use')}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="press hairline inline-flex min-h-10 items-center rounded-full bg-wash px-4 text-caption font-semibold">
          {t('cancel')}
        </button>
      </div>
    </div>
  )
}

// Distance between the first two pointers down, or null with fewer than two.
function spread(points: Map<number, { x: number; y: number }>) {
  const [a, b] = [...points.values()]
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null
}

// React's onWheel is passive, so it cannot stop the page scrolling under the frame; a native
// listener with passive: false can.
function useWheelZoom(frame: React.RefObject<HTMLDivElement | null>, max: number, setZoom: (update: (zoom: number) => number) => void) {
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      setZoom((zoom) => clampZoom(clampZoom(zoom, max) * (event.deltaY < 0 ? 1.1 : 1 / 1.1), max))
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [frame, max, setZoom])
}
