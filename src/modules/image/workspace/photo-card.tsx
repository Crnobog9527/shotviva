'use client'

import { useFormatter, useTranslations } from 'next-intl'
/* eslint-disable @next/next/no-img-element -- local object URL of the picked photo */
import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { REPLAY_BLOCK_CLASS } from '@/core/analytics/browser'
import { UPLOAD_ACCEPT } from '@/core/storage/rules'

import { ShortDay } from '../again/short-day'
import { percent } from '../generation/progress'
import type { UploadState } from './use-upload'
import type { PickedPhoto } from './use-photo'

// The crop step and its canvas code load only when Crop is pressed (keeps /photos' first load in budget).
const PhotoCrop = lazy(() => import('./photo-crop'))

// The picked photo (DESIGN "Upload Zone", §4.4): a 4:5 thumbnail with the upload's visible
// stage, Compressing → Uploading with a bar → Uploaded, and a ghost "Replace photo". A photo kept
// from an earlier work (Make again, T40) says so, and when that work was made.
// "Crop" (Owner 2026-12-09) opens the crop step under the card for a freshly picked photo; the
// cut-out goes back through onPick like a replacement. `cropHint`: food templates say why.
type CardPhoto = PickedPhoto & { keptFrom?: string; name?: string }

export function PhotoCard({ photo, upload, onPick, onRemove, cropHint = false }: { onRemove?(): void; photo: CardPhoto; upload: UploadState; onPick(file: File): void; cropHint?: boolean }) {
  const t = useTranslations('app')
  // The url the crop was opened on: the crop shows only while that photo is still on the card.
  const [cropping, setCropping] = useState<string | null>(null)
  const open = cropping !== null && cropping === photo.url
  const canCrop = photo.keptFrom === undefined && upload.phase !== 'error'
  // The photo on the card now, read when a cut-out finishes (the encode is async): a cut-out
  // only replaces the photo it was made from, never a newer one.
  const current = useRef(photo.url)
  useEffect(() => {
    current.current = photo.url
  }, [photo.url])
  return (
    <>
      <PhotoRow photo={photo} upload={upload} onPick={onPick} onRemove={onRemove} locked={open} onCrop={canCrop && !open ? () => setCropping(photo.url) : undefined} />
      {open ? (
        <Suspense fallback={null}>
          <PhotoCrop
            url={photo.url}
            name={photo.name}
            onCancel={() => setCropping(null)}
            onDone={(file) => {
              const from = photo.url
              setCropping(null)
              if (file && current.current === from) onPick(file)
            }}
          />
        </Suspense>
      ) : canCrop && cropHint ? (
        <p className="mt-2 text-caption leading-[1.4] text-muted-foreground">{t('workspace.crop.hint')}</p>
      ) : null}
    </>
  )
}

// `locked` while the crop is open: Replace and Remove wait, so a late cut-out cannot land on a
// newer photo or bring a removed one back.
function PhotoRow({ photo, upload, onPick, onRemove, onCrop, locked }: { locked: boolean; onRemove?(): void; onCrop?(): void; photo: CardPhoto; upload: UploadState; onPick(file: File): void }) {
  const t = useTranslations('app')
  const format = useFormatter()
  const size = format.number(photo.bytes / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="hairline-lit flex items-center gap-4 rounded-panel bg-card p-3">
      <div className="relative aspect-[4/5] w-24 flex-none overflow-hidden rounded-inner bg-muted">
        <img src={photo.url} alt={t('workspace.photoAlt')} className={`${REPLAY_BLOCK_CLASS} size-full object-cover`} />
      </div>
      <div className="min-w-0 flex-1" aria-live="polite">
        <UploadStage upload={upload} kept={photo.keptFrom !== undefined} />
        <PhotoSize size={t('units.megabytes', { size })} keptFrom={photo.keptFrom} className="mt-2" />
        <button
          type="button"
          disabled={locked}
          onClick={() => input.current?.click()}
          className="press hairline relative mt-2 disabled:opacity-50 inline-flex min-h-9 items-center gap-2 rounded-full bg-wash px-4 text-caption font-semibold before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" />
          </svg>
          {t(upload.phase === 'error' ? 'workspace.chooseAnother' : 'workspace.replace')}
        </button>
        {onCrop ? <button type="button" className="press ml-2 min-h-9 text-caption font-semibold" onClick={onCrop}>{t('workspace.crop.open')}</button> : null}
        {onRemove ? <button type="button" disabled={locked} className="press ml-2 min-h-9 text-caption disabled:opacity-50" onClick={onRemove}>{t('workspace.tile.remove')}</button> : null}
        <input
          ref={input}
          type="file"
          accept={UPLOAD_ACCEPT}
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) onPick(file)
            event.currentTarget.value = ''
          }}
        />
      </div>
    </div>
  )
}

// "0.9 MB", or "From 28 Oct · 0.9 MB" for a kept photo.
export function PhotoSize({ size, keptFrom, className }: { size: string; keptFrom?: string; className: string }) {
  const t = useTranslations('app.workspace.again')
  return (
    <p className={`font-mono text-caption leading-[1.4] text-muted-foreground ${className}`}>
      {keptFrom ? t.rich('keptFrom', { size, day: () => <ShortDay iso={keptFrom} /> }) : size}
    </p>
  )
}

export function UploadStage({ upload, kept }: { upload: UploadState; kept?: boolean }) {
  const t = useTranslations('app')
  if (upload.phase === 'done') return <Uploaded kept={kept === true} />
  if (upload.phase === 'local') return null
  if (upload.phase === 'error') {
    return <p role="alert" className="text-caption leading-[1.4] text-destructive">{t(`errors.${upload.code}`)}</p>
  }
  const uploading = upload.phase === 'uploading'
  const fraction = uploading ? upload.progress : 0
  return (
    <>
      <span className="text-body leading-none font-semibold">{t(upload.phase === 'idle' ? 'workspace.waitingUpload' : uploading ? 'workspace.uploading' : 'workspace.compressing')}</span>
      <span
        role="progressbar"
        aria-label={t(uploading ? 'workspace.uploadingAria' : 'workspace.compressingAria')}
        aria-valuenow={percent(fraction)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 block h-1 overflow-hidden rounded-full bg-wash-strong"
      >
        <span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${uploading ? percent(fraction) : upload.phase === 'idle' ? 0 : 8}%` }} />
      </span>
    </>
  )
}

// "Uploaded", or for a photo kept from an earlier work "Original photo, kept with the work".
function Uploaded({ kept }: { kept: boolean }) {
  const t = useTranslations('app.workspace')
  return (
    <span className="inline-flex items-start gap-2 text-body leading-[1.2] font-semibold">
      <Tick />
      {t(kept ? 'again.kept' : 'uploaded')}
    </span>
  )
}

// Success tick on its 16% tint: uploaded, and each finished stage while developing.
export function Tick() {
  return (
    <span aria-hidden="true" className="grid size-[18px] flex-none place-items-center rounded-full bg-success-tint text-success">
      <svg viewBox="0 0 24 24" className="size-[11px]" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  )
}
