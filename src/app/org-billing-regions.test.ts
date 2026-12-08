import { NextIntlClientProvider } from 'next-intl'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it } from 'vitest'

import { BILLING_COUNTRIES } from '@/core/org/billing/profile'
import { BillingFields, COUNTRIES, type BillingDraft } from '@/core/org/ui/billing-profile-fields'
import en from '@/site/messages/en.json'
import zh from '@/site/messages/zh.json'

const draft: BillingDraft = { legalName: '', taxId: '', country: 'HK', postcode: '', state: '', invoiceEmail: '' }
const Provider = NextIntlClientProvider as unknown as FunctionComponent<{ locale: string; messages: typeof zh; timeZone: string }>
const render = (locale: 'zh' | 'en') => renderToStaticMarkup(createElement(Provider,
  { locale, messages: locale === 'zh' ? zh : en, timeZone: 'UTC' }, createElement(BillingFields, { draft, set: () => {} })))
const setDisplayNames = (value: unknown) => Object.defineProperty(Intl, 'DisplayNames', { value, configurable: true, writable: true })

const RealDisplayNames = Intl.DisplayNames
afterEach(() => { setDisplayNames(RealDisplayNames) })

// The server (Node) and the browser ship different region data (中国香港特别行政区 vs 香港), so a
// name computed at render broke hydration on the org console (#418). The names must not depend on it.
it.each(['zh', 'en'] as const)('renders the same region names whatever region data the runtime has (%s)', (locale) => {
  const server = render(locale)
  setDisplayNames(class { of(code: string) { return `other ${code}` } })
  expect(render(locale)).toBe(server)
  expect(server).toContain(locale === 'zh' ? '>中国香港</option>' : '>Hong Kong SAR, China</option>')
  expect(server).not.toMatch(/特别行政区|SAR China</)
})

it('names every country the server accepts, in both languages', () => {
  expect([...COUNTRIES]).toEqual([...BILLING_COUNTRIES])
  for (const messages of [zh, en]) expect(Object.keys(messages.app.org.billing.regions)).toEqual([...COUNTRIES])
})
