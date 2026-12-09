'use client'

/* eslint-disable @next/next/no-img-element -- local object URL of the picked photo */
import { useTranslations } from 'next-intl'
import { useRef, useState, type PointerEvent, type WheelEvent } from 'react'

import { REPLAY_BLOCK_CLASS } from '@/core/analytics/browser'

import { clampZoom, cropRect, isWholePhoto, MAX_ZOOM, panCentre, photoPlacement, type Centre } from './crop-math'
import { cropPhoto } from './crop-photo'

type Props = { url: string; name?: string; onDone(file: File | null): void; onCancel(): void }

// The crop step (Owner 2026-12-09): a photo of a whole table or a full tray makes the model copy
// the table or the tray. The user zooms in on one serving or a few pieces: drag to move, the
// slider (or the wheel) to zoom. The frame keeps the photo's own ratio. "Use this part" hands the
// cut-out back as a new file; at zoom 1 nothing changes and no second upload starts.
export function PhotoCrop({ url, name, onDone, onCancel }: Props) {
  const t = useTranslations('app.workspace.crop')
  const frame = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const [ratio, setRatio] = useState<number | null>(null)
  const [zoom, setZoom] = useState(1.5)
  const [centre, setCentre] = useState<Centre>({ x: 0.5, y: 0.5 })
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const place = photoPlacement(zoom, centre)

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const last = drag.current
    const box = frame.current?.getBoundingClientRect()
    if (!last || last.id !== event.pointerId || !box) return
    setCentre((value) => panCentre(value, zoom, event.clientX - last.x, event.clientY - last.y, box.width, box.height))
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  const wheel = (event: WheelEvent<HTMLDivElement>) => setZoom((value) => clampZoom(value * (event.deltaY < 0 ? 1.1 : 1 / 1.1)))
  const confirm = async () => {
    const img = image.current
    if (!img || isWholePhoto(zoom)) return onDone(null)
    setBusy(true)
    setFailed(false)
    try {
      const rect = cropRect(img.naturalWidth, img.naturalHeight, zoom, centre)
      onDone(await cropPhoto(url, rect, name ?? 'photo.jpg', typeOf(name)))
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <div className="hairline-lit mt-3 rounded-panel bg-card p-3" role="group" aria-label={t('title')}>
      <p className="text-body leading-[1.3] font-semibold">{t('title')}</p>
      <p className="mt-1 text-caption leading-[1.4] text-muted-foreground">{t('help')}</p>
      <div
        ref={frame}
        className="relative mx-auto mt-3 max-h-[60vh] w-full touch-none overflow-hidden rounded-inner bg-muted select-none"
        style={{ aspectRatio: ratio ?? undefined, maxWidth: ratio ? `calc(60vh * ${ratio})` : undefined, cursor: 'grab' }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onWheel={wheel}
      >
        <img
          ref={image}
          src={url}
          alt={t('title')}
          draggable={false}
          onLoad={(event) => setRatio(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)}
          className={`${REPLAY_BLOCK_CLASS} pointer-events-none absolute max-w-none`}
          style={{ width: `${place.size}%`, height: `${place.size}%`, left: `${place.left}%`, top: `${place.top}%` }}
        />
      </div>
      <label className="mt-3 flex items-center gap-3 text-caption text-muted-foreground">
        {t('zoom')}
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.05}
          value={zoom}
          onChange={(event) => setZoom(clampZoom(Number(event.currentTarget.value)))}
          className="flex-1 accent-primary"
        />
      </label>
      {failed ? <p role="alert" className="mt-2 text-caption text-destructive">{t('failed')}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy || ratio === null} onClick={confirm} className="press inline-flex min-h-10 items-center rounded-full bg-primary px-4 text-caption font-semibold text-primary-foreground disabled:opacity-50">
          {t('use')}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="press hairline inline-flex min-h-10 items-center rounded-full bg-wash px-4 text-caption font-semibold">
          {t('cancel')}
        </button>
      </div>
    </div>
  )
}

function typeOf(name?: string) {
  const lower = name?.toLowerCase() ?? ''
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  return 'image/jpeg'
}
