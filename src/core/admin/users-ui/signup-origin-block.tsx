import type { ReactNode } from 'react'

import { GROWTH_COPY } from '../growth-ui/copy'
import { formatBeijing } from '../shell/format'
import type { SignupGeo, SignupOrigin, SignupTouch } from '../users/detail-types'
import { USERS_COPY } from './copy'

// 「注册来源」 on the user detail's 其他 tab (Owner 2026-12-14): the channel the browser first came
// from (signup-source.ts keys, labelled as on the growth page), the referring site and landing
// page, the campaign tags, and the place the sign-up IP is in.

const COPY = USERS_COPY.extras.origin
const SOURCES = GROWTH_COPY.sources

const countries = (() => {
  try {
    return new Intl.DisplayNames(['zh-CN'], { type: 'region' })
  } catch {
    return null
  }
})()

export function placeText(geo: SignupGeo): string {
  const country = geo.country ? (countries?.of(geo.country) ?? geo.country) : null
  return [country, geo.region, geo.city].filter(Boolean).join(' · ')
}

export function channelText(touch: SignupTouch): string {
  const [group] = touch.key.split(':')
  const groupLabel = (SOURCES.groups as Record<string, { label: string }>)[group ?? '']?.label ?? touch.key
  const source = SOURCES.sourceLabels[touch.key]
  if (touch.key === 'other' && touch.backlink) return `${groupLabel} · ${COPY.backlink(touch.backlink.name)}`
  if (touch.key === 'other' && touch.referrerHost) return `${groupLabel} · ${touch.referrerHost}`
  return source ? `${groupLabel} · ${source}` : groupLabel
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

function TouchFacts({ touch }: { touch: SignupTouch }) {
  const utm = Object.entries(touch.utm).filter(([, value]) => value).map(([key, value]) => `utm_${key}=${value}`)
  const marks = [
    touch.affiliateSlug ? COPY.affiliate(touch.affiliateSlug) : null,
    touch.shareTemplateId ? COPY.share(touch.shareTemplateId) : null,
    touch.graylum ? COPY.graylum : null,
  ].filter(Boolean)
  return (
    <>
      <Fact label={COPY.channel}>
        <span className="font-medium">{channelText(touch)}</span>
        {touch.key === 'direct' ? <span className="block text-xs text-muted-foreground">{COPY.directHelp}</span> : null}
        {marks.map((mark) => (
          <span key={mark} className="block text-xs text-muted-foreground">{mark}</span>
        ))}
      </Fact>
      <Fact label={COPY.referrer}>{touch.referrerHost ?? USERS_COPY.never}</Fact>
      <Fact label={COPY.landing}><span className="font-mono text-xs">{touch.landingPath}</span></Fact>
      {utm.length ? <Fact label={COPY.utm}><span className="font-mono text-xs">{utm.join(' · ')}</span></Fact> : null}
      <Fact label={COPY.landedAt}>{formatBeijing(touch.landedAt) ?? USERS_COPY.never}</Fact>
    </>
  )
}

export function SignupOriginBlock({ origin, signupIp }: { origin: SignupOrigin | 'failed'; signupIp: string | null }) {
  return (
    <section className="grid content-start gap-2 rounded-lg border border-border p-4 text-sm">
      <h2 className="font-semibold">{COPY.title}</h2>
      {origin === 'failed' ? (
        <p className="text-muted-foreground">{COPY.failed}</p>
      ) : (
        <dl className="grid gap-1.5">
          {origin.touch ? <TouchFacts touch={origin.touch} /> : <Fact label={COPY.channel}><span className="text-muted-foreground">{COPY.touchNone}</span></Fact>}
          <Fact label={COPY.place}>
            {origin.geo ? placeText(origin.geo) : <span className="text-muted-foreground">{COPY.placeNone}</span>}
            {signupIp ? (
              <a className="ml-2 text-xs underline underline-offset-2" href={`https://ipinfo.io/${encodeURIComponent(signupIp)}`} target="_blank" rel="noopener noreferrer">
                {COPY.lookup}
              </a>
            ) : null}
            <span className="block text-xs text-muted-foreground">{COPY.placeHelp}</span>
          </Fact>
        </dl>
      )}
    </section>
  )
}
