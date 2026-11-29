'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { REPLAY_BLOCK_CLASS } from '@/core/analytics/replay'
import { buttonVariants } from '@/core/ui/button'
import { cn } from '@/core/ui/cn'
import { ResponsiveSheet } from '@/core/ui/responsive-sheet'

import { GroundedImg } from '../result/grounded-img'
import { albumSrc, noteSaved } from './album-save'

type Props = { jobIds: readonly string[]; onClose(): void }

// 「存到相册」 on a phone whose browser cannot hand files to the share sheet: a sheet over the page
// (a bottom drawer on phones, a dialog from md up) with the picked works as a small grid. Each
// tile's <img> keeps the original file as its src, only CSS makes it small, so a long press saves
// the full image. Nothing sits over an image and nothing turns the long-press menu off. The grid
// scrolls inside the sheet; every picked work is in it and loads as it comes near.
export function AlbumView({ jobIds, onClose }: Props) {
  const t = useTranslations('app.workShare.bulk')
  const single = jobIds.length === 1
  return (
    <ResponsiveSheet open onOpenChange={(next) => (next ? undefined : onClose())} title={t('albumTitle')} description={t('albumHint')}>
      <p className="mt-3 text-caption text-muted-foreground tabular-nums">{t('albumTotal', { count: jobIds.length })}</p>
      {/* data-vaul-no-drag: a drag on the grid scrolls it, it never drags the drawer down. */}
      <ol data-vaul-no-drag="" className={cn('mt-2 grid max-h-[min(46dvh,26rem)] gap-2 overflow-y-auto overscroll-contain', single ? 'grid-cols-1' : 'grid-cols-3')}>
        {jobIds.map((id, index) => (
          <AlbumPhoto key={id} jobId={id} index={index} total={jobIds.length} single={single} />
        ))}
      </ol>
      <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: 'cta', size: 'cta' }), 'mt-4')}>
        {t('albumDone')}
      </button>
    </ResponsiveSheet>
  )
}

// The first six load at once, the rest as they come near. One that did not load says so and loads
// again on a tap (the route is never cached). One that loaded is noted as downloaded, once
// (album-save.ts).
export function AlbumPhoto({ jobId, index, total, single }: { jobId: string; index: number; total: number; single: boolean }) {
  const t = useTranslations('app.workShare.bulk')
  const [failed, setFailed] = useState(false)
  const place = t('albumCount', { index: index + 1, total })
  return (
    <li className={cn('relative overflow-hidden rounded-tile bg-wash', single ? 'h-[min(40dvh,20rem)]' : 'aspect-square')}>
      {failed ? (
        <button type="button" onClick={() => setFailed(false)} className="absolute inset-0 grid place-items-center px-2 text-caption text-muted-foreground">
          {t('albumRetry')}
        </button>
      ) : (
        <GroundedImg
          src={albumSrc(jobId)}
          alt={place}
          ground="white"
          loading={index < 6 ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => noteSaved(albumSrc(jobId))}
          onError={() => setFailed(true)}
          className={`${REPLAY_BLOCK_CLASS} absolute inset-0 m-auto block max-h-full max-w-full object-contain select-auto [-webkit-touch-callout:default]`}
        />
      )}
    </li>
  )
}
