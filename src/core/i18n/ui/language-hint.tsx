'use client'

import { useLocale } from 'next-intl'
import { lazy, Suspense, useEffect, useState } from 'react'

import { hasChosenLocale, prefersChinese, rememberLocale } from '../locale-cookie'
import { matchesPaths } from '../paths'
import { usePathname } from '../navigation'
import './language-hint.css'

export type HintInput = {
  locale: string
  path: string
  translatedPaths: readonly string[]
  languages: readonly string[]
  cookie: string
}

// ARCHITECTURE §17 「提醒」: an English page that has a Chinese twin, a browser that lists Chinese
// anywhere in its languages, and no choice yet (either language). It shows on every visit until
// the visitor chooses: 「切换」, the close, or a pick in the globe menu.
export function shouldHint({ locale, path, translatedPaths, languages, cookie }: HintInput): boolean {
  return locale === 'en' && matchesPaths(path, translatedPaths) && prefersChinese(languages) && !hasChosenLocale(cookie)
}

// Browser-only facts, read once after hydration: the server render never shows the hint, so the
// marketing pages stay static.
export function useLanguageHint(translatedPaths: readonly string[]) {
  const locale = useLocale()
  const path = usePathname()
  const [on, setOn] = useState(false)
  useEffect(() => {
    const languages = navigator.languages?.length ? navigator.languages : [navigator.language]
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOn(shouldHint({ locale, path, translatedPaths, languages, cookie: document.cookie }))
  }, [locale, path, translatedPaths])
  return {
    on,
    dismiss() {
      rememberLocale('en')
      setOn(false)
    },
  }
}

// The bubble itself (language-hint-bubble.tsx), loaded on demand: most visitors never see it, and
// no page's first-load JS carries it.
const Bubble = lazy(() => import('./language-hint-bubble'))

export function LanguageHintBubble(props: { href: string; onDismiss: () => void }) {
  return (
    <Suspense fallback={null}>
      <Bubble {...props} />
    </Suspense>
  )
}
