'use client'

import { X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef } from 'react'

import { useConsent } from '../../analytics/consent-ui/use-consent'
import { publicEnv } from '../../public-env'
import { rememberLocale } from '../locale-cookie'
import { keepQuery } from './keep-query'
import './language-hint-bubble.css'

// The bottom strip of a screen, where the phone toast sits (language-hint.css: 44px, 12px off the
// home-indicator inset), with room to spare.
const STRIP = 96

// Marks the bubble data-low while the home generator's primary block (.mk-panel-cta, on the home
// and landing pages) is in that strip; only the phone toast acts on it. Read on scroll and on layout changes, from the document each
// time, so a block that mounts or is replaced later counts too.
function useStepAside() {
  const bubble = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const check = () => {
      const low = [...document.querySelectorAll('.mk-panel-cta')].some((block) => {
        const { top, bottom } = block.getBoundingClientRect()
        return bottom > window.innerHeight - STRIP && top < window.innerHeight
      })
      bubble.current?.toggleAttribute('data-low', low)
    }
    const resized = new ResizeObserver(check)
    resized.observe(document.body)
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => {
      resized.disconnect()
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
  }, [])
  return bubble
}

// True while the cookie bar is wanted, from before its code loads: it has the toast's place.
function useConsentAsking(): boolean {
  const { mode } = useConsent()
  return Boolean(publicEnv.NEXT_PUBLIC_POSTHOG_KEY || publicEnv.NEXT_PUBLIC_PVUV_SITE) && mode !== 'hidden'
}

// The bubble under the globe (DESIGN §6.9 item 4); on a phone page with the row of pages right
// under the globe it is a toast at the bottom of the screen (language-hint.css), held back while
// the cookie bar, which sits there, is asking. Written in Chinese on the English page, since it
// speaks to a Chinese reader; a polite status, so a screen reader hears it without the focus
// moving. 「切换」 is a real link to the Chinese twin that stores the choice first.
export default function LanguageHintBubble({ href, onDismiss }: { href: string; onDismiss: () => void }) {
  const t = useTranslations('locale.hint')
  const asking = useConsentAsking()
  const bubble = useStepAside()
  return (
    <div ref={bubble} role="status" lang="zh-Hans" className="lh-bubble font-cjk-system" data-held={asking ? '' : undefined}>
      <span>{t('text')}</span>
      <a
        href={href}
        hrefLang="zh-Hans"
        className="lh-switch"
        onClick={(event) => {
          rememberLocale('zh')
          keepQuery(event.currentTarget)
        }}
      >
        {t('switch')}
      </a>
      <button type="button" aria-label={t('dismiss')} title={t('dismiss')} className="lh-close" onClick={onDismiss}>
        <X aria-hidden className="size-4" strokeWidth={2.2} />
      </button>
    </div>
  )
}
