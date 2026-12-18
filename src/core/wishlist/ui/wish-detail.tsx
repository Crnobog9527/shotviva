'use client'

/* eslint-disable @next/next/no-img-element -- short-lived signed R2 URLs, not optimisable */
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

import { REPLAY_BLOCK_CLASS } from '../../analytics/browser'
import { Link } from '../../i18n/ui'
import { ResponsiveSheet } from '../../ui/responsive-sheet'
import type { VoteResult, WallCard as WallCardData } from '../types'
import { ChevronIcon } from './icons'
import { VoteButton, VoteCount } from './vote-button'

type Props = { card: WallCardData; start: number | null; onClose(): void; canVote: boolean; now: Date; onVote(result: VoteResult): void }

// One request opened from the wall (Owner 2026-12-18): every reference photo, stepped through
// with the arrows, the arrow keys or a swipe, and under it the whole note (the card cuts it at
// four lines), who asked and when, the shipped template and the vote. A bottom drawer on phones,
// a centred dialog from md up (ResponsiveSheet).
export function WishDetail({ card, start, onClose, canVote, now, onVote }: Props) {
  const t = useTranslations('app.wishlist')
  const format = useFormatter()
  return (
    <ResponsiveSheet
      open={start !== null}
      onOpenChange={(value) => !value && onClose()}
      title={t('detail.title')}
      description={t('byline', { name: card.authorLabel, when: format.relativeTime(new Date(card.createdAt), now) })}
    >
      {start !== null && (
        <div className="wl-detail mt-4 grid gap-4">
          <PhotoViewer urls={card.imageUrls} start={start} />
          <p className="wl-text">{card.description}</p>
          {card.template && (
            <Link
              href={`/generate/${card.template.id}`}
              className="press flex min-h-11 items-center justify-between gap-2 text-label font-medium text-success hover:underline hover:underline-offset-3"
            >
              <span className="min-w-0">{t.rich('nowTemplate', { name: card.template.name, b: (chunks) => <b className="font-semibold">{chunks}</b> })}</span>
              <ChevronIcon />
            </Link>
          )}
          <div className="flex justify-end">
            {card.status === 'live' ? (
              <VoteButton requestId={card.id} voted={card.voted} count={card.votesCount} enabled={canVote} onResult={onVote} />
            ) : (
              <VoteCount count={card.votesCount} />
            )}
          </div>
        </div>
      )}
    </ResponsiveSheet>
  )
}

// The photos side by side in a snapping track, one in view: a finger swipes it natively, the
// buttons and ← / → step it, and the count follows whichever photo has settled in view. On a
// phone the drawer never takes the swipe (data-vaul-no-drag).
function PhotoViewer({ urls, start }: { urls: readonly string[]; start: number }) {
  const t = useTranslations('app.wishlist')
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(start)
  const count = urls.length
  useLayoutEffect(() => {
    const node = track.current
    if (node) node.scrollLeft = start * node.clientWidth
  }, [start])
  if (count === 0) return null
  const go = (to: number) => {
    const node = track.current
    if (!node || to < 0 || to >= count) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    node.scrollTo({ left: to * node.clientWidth, behavior: reduce ? 'auto' : 'smooth' })
    setIndex(to)
  }
  const settle = () => {
    const node = track.current
    if (node && node.clientWidth > 0) setIndex(Math.min(count - 1, Math.max(0, Math.round(node.scrollLeft / node.clientWidth))))
  }
  const keys = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (!by) return
    event.preventDefault()
    go(index + by)
  }
  return (
    <div role="group" aria-roledescription={t('detail.photos')} aria-label={t('detail.photos')} onKeyDown={keys} className="relative">
      <div ref={track} data-vaul-no-drag="" tabIndex={0} onScroll={settle} className="wl-detail-track">
        {urls.map((url, at) => (
          <img key={url} src={url} alt={t('imageAlt', { index: at + 1, count })} className={REPLAY_BLOCK_CLASS} aria-hidden={at !== index} />
        ))}
      </div>
      {count > 1 && (
        <>
          <StepButton side="left" label={t('detail.prev')} disabled={index === 0} onClick={() => go(index - 1)}>
            <ChevronLeft className="size-5" aria-hidden />
          </StepButton>
          <StepButton side="right" label={t('detail.next')} disabled={index === count - 1} onClick={() => go(index + 1)}>
            <ChevronRight className="size-5" aria-hidden />
          </StepButton>
          <span className="wl-count" aria-live="polite">
            {t('detail.count', { n: index + 1, total: count })}
          </span>
        </>
      )}
    </div>
  )
}

function StepButton({ side, label, disabled, onClick, children }: { side: 'left' | 'right'; label: string; disabled: boolean; onClick(): void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`press absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-frost-light text-foreground backdrop-blur-sm disabled:invisible ${side === 'left' ? 'left-2' : 'right-2'}`}
    >
      {children}
    </button>
  )
}
