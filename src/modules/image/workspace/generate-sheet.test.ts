import { readFileSync } from 'node:fs'

import { NextIntlClientProvider } from 'next-intl'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// The site's real messages, read as files (modules never import site/).
const messagesOf = (locale: string) => JSON.parse(readFileSync(new URL(`../../../site/messages/${locale}.json`, import.meta.url), 'utf8')) as object
const en = messagesOf('en')
const zh = messagesOf('zh')

vi.mock('@/core/billing/paywall', () => ({ usePaywall: () => ({ open: vi.fn() }) }))

const { GenerateFooter } = await import('./generate-sheet')
type State = Parameters<typeof GenerateFooter>[0]['state']

const Intl = NextIntlClientProvider as unknown as FunctionComponent<{ locale: string; messages: object; timeZone: string; onError(): void }>
const render = (messages: object, locale: string, state: State, extra: { chosen?: 'paid' | 'free' | null; orgOnly?: boolean } = {}) =>
  renderToStaticMarkup(createElement(Intl, { locale, messages, timeZone: 'UTC', onError: () => {} },
    createElement(GenerateFooter, { state, chosen: extra.chosen ?? null, orgOnly: extra.orgOnly ?? false, onConfirm: () => {}, onClose: () => {} })))

// #1020 validation step 8: the dialog's Get credits button showed app.workspace.getCreditsCta, its
// message rendered without the <mono> tag. Every footer state must render a sentence, never a key.
const STATES: State[] = [
  { kind: 'get-credits', cost: 20, needed: 8, count: 1 },
  { kind: 'get-credits', cost: 200, needed: 80, count: 10 },
  { kind: 'generate', cost: 20, pools: ['paid', 'free'], count: 1 },
  { kind: 'wait', limit: 2 },
  { kind: 'need-photo' },
  { kind: 'uploading' },
  { kind: 'need-copy' },
  { kind: 'need-size' },
  { kind: 'no-options' },
  { kind: 'checking' },
]

describe('generate dialog footer', () => {
  for (const [locale, messages] of [['en', en], ['zh', zh]] as const) {
    it(`renders every state as copy in ${locale}, never a raw message key`, () => {
      for (const state of STATES) {
        for (const extra of [{}, { chosen: 'paid' as const }, { orgOnly: true }]) {
          const html = render(messages, locale, state, extra)
          expect(html, `${state.kind} ${JSON.stringify(extra)}`).not.toMatch(/\b(app|workspace|generateDialog)\.[a-zA-Z]/)
        }
      }
    })
  }

  it('shows the credits still needed on Get credits', () => {
    expect(render(en, 'en', STATES[0]!)).toMatch(/>8</)
  })
})
