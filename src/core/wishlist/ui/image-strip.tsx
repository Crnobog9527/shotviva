'use client'

/* eslint-disable @next/next/no-img-element -- short-lived signed R2 URLs, not optimisable */
import { useFormatter, useTranslations } from 'next-intl'

import { REPLAY_BLOCK_CLASS } from '../../analytics/browser'
import { StackIcon } from './icons'

// The reference photos on a print (B comp wishlist.html .refs): one fills the width, more scroll
// sideways with a count in the corner. A tap opens the request's detail sheet on that photo,
// where every photo can be stepped through (Owner 2026-12-18); long-press does nothing
// (DESIGN §8.3). Without `onOpen` (the guide's inert example) the photos are only pictures.
export function ImageStrip({ urls, onOpen }: { urls: readonly string[]; onOpen?: (index: number) => void }) {
  const t = useTranslations('app.wishlist')
  const format = useFormatter()
  if (urls.length === 0) return null
  const alt = (index: number) => t('imageAlt', { index: index + 1, count: urls.length })
  return (
    <div className="wl-refs">
      {urls.map((url, index) =>
        onOpen ? (
          <button key={url} type="button" onClick={() => onOpen(index)} aria-label={alt(index)} aria-haspopup="dialog" className="press">
            <img className={REPLAY_BLOCK_CLASS} src={url} alt="" loading="lazy" />
          </button>
        ) : (
          <span key={url}>
            <img className={REPLAY_BLOCK_CLASS} src={url} alt="" loading="lazy" />
          </span>
        ),
      )}
      {urls.length > 1 && (
        <span className="wl-count" aria-hidden="true">
          <StackIcon />
          {format.number(urls.length)}
        </span>
      )}
    </div>
  )
}
