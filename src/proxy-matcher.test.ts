import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

// The proxy's matcher is a regex in a string (Next reads it statically, so it cannot be imported
// without the proxy's server modules). Covers on /assets/* never touch the session (T51).
const source = readFileSync(join(process.cwd(), 'src', 'proxy.ts'), 'utf8')
const pattern = /matcher: \['(.+)'\]/.exec(source)?.[1]?.replace(/\\\\/g, '\\') ?? ''
const runsOn = (path: string) => new RegExp(`^${pattern}$`).test(path)

describe('proxy matcher', () => {
  it('skips the cover rewrite, static files and analytics', () => {
    expect(runsOn('/assets/covers/pure-white/0a1b2c.webp')).toBe(false)
    expect(runsOn('/assets/covers/x')).toBe(false)
    expect(runsOn('/ingest/e/')).toBe(false)
    expect(runsOn('/fonts/misans/misans-abc.css')).toBe(false)
    expect(runsOn('/fonts/instrument-serif/instrument-serif-0a1b2c.woff2')).toBe(false)
  })

  // T58: the locale router would otherwise rewrite these into the [locale] tree.
  it('skips the app icons and the web app manifest', () => {
    expect(runsOn('/favicon.ico')).toBe(false)
    expect(runsOn('/icon.svg')).toBe(false)
    expect(runsOn('/apple-icon.png')).toBe(false)
    expect(runsOn('/icons/icon-192.png')).toBe(false)
    expect(runsOn('/manifest.webmanifest')).toBe(false)
  })

  // The pre-sized copies of public pictures (core/presized), fetched by the image CDN with its header:
  // the proxy would answer those 404 (image-cdn-guard.ts), and an AVIF is not in the extension list.
  it('skips the pre-sized pictures in both formats', () => {
    expect(runsOn('/presized/v1/w640/home/hero-set-phone.avif')).toBe(false)
    expect(runsOn('/presized/v1/w640/home/hero-set-phone.webp')).toBe(false)
    expect(runsOn('/assets/presized/v1/w384/covers/x/after-0123456789abcdef.avif')).toBe(false)
  })

  // A share page's display copy through the image CDN (core/work-share/share-image-host.ts): no
  // session refresh or cookie may land in a response EdgeOne keeps, and the CDN header would 404 it.
  it('skips the share display copy route but not the full file route beside it', () => {
    const base = `/api/s/w/${'a'.repeat(32)}/22222222-2222-4222-8222-222222222222`
    expect(runsOn(`${base}/after/w768.webp`)).toBe(false)
    expect(runsOn(`${base}/before/w768.webp`)).toBe(false)
    expect(runsOn(`${base}/after`)).toBe(true)
  })

  // The Graylum intro animations in public/: a video request must not land on the not-found page.
  it('skips the intro animation videos but not a page that merely mentions them', () => {
    expect(runsOn('/partners/graylum/graylum-hero-6steps.mp4')).toBe(false)
    expect(runsOn('/partners/graylum/graylum-hero-6steps-en.webm')).toBe(false)
    expect(runsOn('/partners/graylum/graylum-hero-6steps-poster.webp')).toBe(false)
    expect(runsOn('/pricing/mp4')).toBe(true)
  })

  // T90: the version check never touches the session.
  it('skips /api/version but not the other API routes', () => {
    expect(runsOn('/api/version')).toBe(false)
    expect(runsOn('/api/versions')).toBe(true)
  })

  // The app's anonymous speed numbers: no session refresh, so no cookie is read or set for them.
  it('skips /api/vitals but not lookalikes', () => {
    expect(runsOn('/api/vitals')).toBe(false)
    expect(runsOn('/api/vitals/x')).toBe(true)
    expect(runsOn('/api/vitalsx')).toBe(true)
  })

  it('skips the service worker script (public, no cookies) but not lookalikes', () => {
    expect(runsOn('/sw.js')).toBe(false)
    expect(runsOn('/sw.json')).toBe(true)
  })

  it('skips the public catalogue file (edge-cached: no session work, no cookies) but not its siblings', () => {
    expect(runsOn('/api/catalogue/public/zh/latest')).toBe(false)
    expect(runsOn('/api/catalogue/forms')).toBe(true)
    expect(runsOn('/api/generate')).toBe(true)
  })

  it('still runs on pages', () => {
    expect(runsOn('/pricing')).toBe(true)
    expect(runsOn('/zh/pricing')).toBe(true)
    expect(runsOn('/generate')).toBe(true)
  })
})
