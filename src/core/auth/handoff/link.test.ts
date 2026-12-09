// The SDK stays inside core/analytics (lint); take its event type from the scrubber.
import { describe, expect, it } from 'vitest'

import { scrubCapture, scrubUrl } from '../../analytics/browser/posthog-config'
import { scrubPvuvBody, scrubPvuvUrl } from '../../analytics/browser/pvuv-scrub'
import { scrubBreadcrumb, scrubEvent } from '../../analytics/sentry-scrub'
import { redact, redactString } from '../../logger'
import { handoffFromHash, handoffNext, isHandoffToken, withHandoff, withHandoffQuery } from './link'

type ErrorEvent = Parameters<typeof scrubEvent>[0]

const TOKEN = `svh_${'c3'.repeat(32)}`
const LINK = 'https://shotviva.com/zh/pricing?buy=pro_monthly&ref=cafe-one'

describe('the hand-off reference on a link', () => {
  it('rides in the fragment only, so no request line or Referer carries it', () => {
    const url = new URL(withHandoff(LINK, TOKEN))
    expect(`${url.origin}${url.pathname}${url.search}`).toBe(LINK)
    expect(url.hash).toBe(`#h=${TOKEN}`)
    expect(withHandoff(`${LINK}#top`, TOKEN)).toBe(`${LINK}#h=${TOKEN}`)
  })

  it('leaves the link alone without a well-formed reference', () => {
    expect(withHandoff(LINK, null)).toBe(LINK)
    expect(withHandoff(LINK, 'svh_1234')).toBe(LINK)
    expect(withHandoff(LINK, `sv_${'c3'.repeat(32)}`)).toBe(LINK)
  })

  it('leaves WeChat as ?handoff= (WeChat drops fragments), replacing any fragment', () => {
    const url = new URL(withHandoffQuery(`${LINK}#top`, TOKEN))
    expect(url.searchParams.get('handoff')).toBe(TOKEN)
    expect(url.searchParams.get('buy')).toBe('pro_monthly')
    expect(url.searchParams.get('ref')).toBe('cafe-one')
    expect(url.hash).toBe('')
    expect(withHandoffQuery(LINK, null)).toBe(LINK)
    expect(withHandoffQuery(LINK, 'svh_1234')).toBe(LINK)
  })

  it('is read back from a fragment, and nothing else is', () => {
    expect(handoffFromHash(`#h=${TOKEN}`)).toBe(TOKEN)
    expect(handoffFromHash(`#x=1&h=${TOKEN}`)).toBe(TOKEN)
    expect(handoffFromHash('#h=svh_nope')).toBeNull()
    expect(handoffFromHash('')).toBeNull()
    expect(isHandoffToken(TOKEN.toUpperCase())).toBe(false)
  })
})

describe('handoffNext', () => {
  it('keeps the plan, the language and the partner of the pricing page', () => {
    expect(handoffNext('/zh/pricing?buy=pro_monthly&ref=cafe-one', 'zh')).toBe('/zh/pricing?buy=pro_monthly&ref=cafe-one')
    expect(handoffNext('/pricing?buy=pack_s&from=graylum&return_to=https%3A%2F%2Fx.test', 'en')).toBe('/pricing?buy=pack_s&from=graylum&return_to=https%3A%2F%2Fx.test')
  })

  it('goes nowhere but the pricing page', () => {
    expect(handoffNext('/zh/account', 'zh')).toBe('/zh/pricing')
    expect(handoffNext('//evil.test/pricing', 'en')).toBe('/pricing')
    expect(handoffNext('/zh/pricing/../admin', 'zh')).toBe('/zh/pricing')
    expect(handoffNext(null, 'zh')).toBe('/zh/pricing')
  })
})

// The pricing and sign-in pages hold it for a moment; none of what leaves for analytics, error
// reporting or the logs may carry it.
describe('the reference never reaches analytics, error reports or logs', () => {
  const page = withHandoff(LINK, TOKEN)
  // WeChat's address bar while the guide is up.
  const held = withHandoffQuery(LINK, TOKEN)

  it('PostHog drops the fragment and the handoff parameter from every address', () => {
    expect(scrubUrl(page)).not.toContain('svh_')
    expect(scrubUrl(held)).toBe('https://shotviva.com/zh/pricing?buy=pro_monthly&ref=cafe-one')
    const capture = scrubCapture({ uuid: '1', event: '$pageview', properties: { $current_url: page, $referrer: held } })
    expect(JSON.stringify(capture)).not.toContain('svh_')
  })

  it('PVUV keeps origin, path and campaign tags only', () => {
    expect(scrubPvuvUrl(page, [])).toBe('https://shotviva.com/zh/pricing')
    expect(scrubPvuvUrl(held, [])).toBe('https://shotviva.com/zh/pricing')
    expect(scrubPvuvBody(JSON.stringify({ u: page, r: page, p: { href: page } }), [])).not.toContain('svh_')
  })

  it('Sentry keeps the path only and redacts the shape anywhere in text', () => {
    const event = { type: undefined, message: `failed at ${page}`, request: { url: held }, extra: { link: page, held } } as ErrorEvent
    expect(JSON.stringify(scrubEvent(event))).not.toContain('svh_')
    expect(JSON.stringify(scrubBreadcrumb({ category: 'navigation', data: { from: page, to: held } }))).not.toContain('svh_')
  })

  it('the logger redacts it in messages and fields', () => {
    expect(redactString(`copied ${page}`)).not.toContain(TOKEN.slice(4))
    expect(redactString(`copied ${held}`)).not.toContain(TOKEN.slice(4))
    expect(JSON.stringify(redact({ link: page, nested: { value: TOKEN } }))).not.toContain(TOKEN.slice(4))
  })
})
