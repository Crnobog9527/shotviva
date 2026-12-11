import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { shouldHint, type HintInput } from './language-hint'
import LanguageHintBubble from './language-hint-bubble'

const consent = vi.hoisted(() => ({ mode: 'hidden' }))
vi.mock('../../analytics/consent-ui/use-consent', () => ({ useConsent: () => consent }))
vi.mock('../../public-env', () => ({ publicEnv: { NEXT_PUBLIC_PVUV_SITE: 'site' } }))
vi.mock('next-intl', () => ({ useLocale: () => 'en', useTranslations: () => (key: string) => key }))
vi.mock('../navigation', () => ({ usePathname: () => '/' }))

const TWINS = ['/', '/pricing']
const hint = (input: Partial<HintInput>) =>
  shouldHint({ locale: 'en', path: '/pricing', translatedPaths: TWINS, languages: ['en-US', 'zh-CN'], cookie: '', ...input })

// ARCHITECTURE §17 「提醒」 / DESIGN §6.9 item 4.
describe('globe language hint', () => {
  it('shows for a browser with Chinese anywhere in its languages, on an English twin, before a choice', () => {
    expect(hint({})).toBe(true)
    expect(hint({ languages: ['zh-TW'] })).toBe(true)
    expect(hint({ path: '/' })).toBe(true)
  })

  it('stays away after any choice', () => {
    expect(hint({ cookie: 'NEXT_LOCALE=en' })).toBe(false)
    expect(hint({ cookie: 'a=1; NEXT_LOCALE=zh' })).toBe(false)
  })

  it('stays away without Chinese, on Chinese pages and on pages without a twin', () => {
    expect(hint({ languages: ['en-US', 'fr'] })).toBe(false)
    expect(hint({ locale: 'zh' })).toBe(false)
    expect(hint({ path: '/terms' })).toBe(false)
  })
})

describe('hint on a phone', () => {
  const markup = () => renderToStaticMarkup(createElement(LanguageHintBubble, { href: '/zh', onDismiss: () => {} }))

  it('is marked held while the cookie bar is asking', () => {
    consent.mode = 'hidden'
    expect(markup()).not.toContain('data-held')
    consent.mode = 'ask'
    expect(markup()).toContain('data-held')
  })

  // A fixed child of a box with backdrop-filter is placed inside that box: the toast would be
  // drawn in the top bar again.
  it('is not held inside the top bar: its glass is on ::before', () => {
    const css = readFileSync('src/app/[locale]/(marketing)/marketing.css', 'utf8')
    const bar = css.match(/\n\s*\.mk-appbar \{[^}]*\}/)?.[0]
    expect(bar).toBeDefined()
    expect(bar).not.toContain('filter')
  })
})
