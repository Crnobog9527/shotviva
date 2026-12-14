import { describe, expect, it } from 'vitest'

import { A7S_ORIGIN, A7S_SCRIPT_SRC } from '../analytics/a7s/config'
import { parsePublicEnv, type RawPublicEnv } from '../public-env-schema'

import { A7S_CSP_ORIGIN, securityHeaderRules } from './response-headers'

const BLANK = { NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, NEXT_PUBLIC_HCAPTCHA_SITEKEY: undefined, NEXT_PUBLIC_POSTHOG_KEY: undefined, NEXT_PUBLIC_POSTHOG_HOST: undefined, NEXT_PUBLIC_APP_VERSION: undefined }

const env = (extra: Partial<RawPublicEnv> = {}) => parsePublicEnv({
  ...BLANK,
  NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
  NEXT_PUBLIC_SENTRY_DSN: 'https://key:secret@o1.ingest.sentry.io/42',
  NEXT_PUBLIC_IMAGE_CDN_URL: 'https://img-eo.example.com',
  NEXT_PUBLIC_PRESIZED_IMAGES_URL: 'https://img-eo.example.com',
  ...extra,
})

const header = (rules: ReturnType<typeof securityHeaderRules>, key: string) =>
  rules.flatMap((rule) => rule.headers).find((h) => h.key === key)?.value

describe('securityHeaderRules', () => {
  it('enforces framing, base, plug-in and inline-handler limits on every path', () => {
    const rules = securityHeaderRules(env(), false)
    expect(rules).toHaveLength(1)
    expect(rules[0].source).toBe('/:path*')
    expect(header(rules, 'Content-Security-Policy')).toBe("base-uri 'none'; object-src 'none'; frame-ancestors 'none'; script-src-attr 'none'")
    expect(header(rules, 'X-Frame-Options')).toBe('DENY')
    expect(header(rules, 'Cross-Origin-Opener-Policy')).toBe('same-origin-allow-popups')
  })

  it('adds the report-only policy only when asked, with origins and no DSN credentials', () => {
    const policy = header(securityHeaderRules(env(), true), 'Content-Security-Policy-Report-Only')
    expect(policy).toContain('https://o1.ingest.sentry.io')
    expect(policy).not.toContain('secret')
    expect(policy).not.toContain('/42')
    expect(policy).toMatch(/script-src [^;]*https:\/\/a7s\.ai/)
    expect(policy).toMatch(/connect-src [^;]*https:\/\/a7s\.ai/)
    expect(policy).toMatch(/img-src [^;]*https:\/\/img-eo\.example\.com/)
  })

  it('keeps the report-only policy off static files and the service worker', () => {
    const source = securityHeaderRules(env(), true)[1].source
    const pattern = new RegExp(`^${source.replace(/^\//, '\\/')}$`)
    expect(pattern.test('/pricing')).toBe(true)
    for (const path of ['/sw.js', '/_next/static/a.js', '/presized/w640/home/a.webp', '/api/version']) {
      expect(pattern.test(path)).toBe(false)
    }
  })

  it('names the same A7s origin as the tag', () => {
    expect(A7S_CSP_ORIGIN).toBe(A7S_ORIGIN)
    expect(new URL(A7S_SCRIPT_SRC).origin).toBe(A7S_CSP_ORIGIN)
  })
})
