import { NextIntlClientProvider } from 'next-intl'
import { createElement, type FunctionComponent, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SplitTags } from './split-tags'

// Owner 2026-11-29: the Phone / AI tags on small covers are hidden below md (CSS only, so the server
// HTML is unchanged); the dialog's and drag compare's full-size pairs keep them on phones.
const messages = { app: { template: { phone: 'Phone', phoneFull: 'Real phone photo', ai: 'AI' } } }
const Intl = NextIntlClientProvider as unknown as FunctionComponent<{ locale: string; messages: typeof messages; timeZone: string }>
const render = (element: ReactElement) => renderToStaticMarkup(createElement(Intl, { locale: 'en', messages, timeZone: 'UTC' }, element))

describe('SplitTags on phones', () => {
  it.each(['card', 'feature', 'thumb'] as const)('%s hides both tags below md and keeps them from md', (size) => {
    const html = render(createElement(SplitTags, { size }))
    expect(html.match(/max-md:hidden/g)).toHaveLength(2)
    expect(html).toContain('Phone')
    expect(html).toContain('>AI<')
  })
  it.each(['pair', 'large'] as const)('%s keeps both tags on phones', (size) => {
    expect(render(createElement(SplitTags, { size }))).not.toContain('max-md:hidden')
  })
})
