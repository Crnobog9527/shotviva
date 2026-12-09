import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'

import { captureHandoffLink } from './proxy-link'

const TOKEN = `svh_${'c3'.repeat(32)}`
const SITE = 'https://shotviva.com'

const at = (path: string, method = 'GET') => captureHandoffLink(new NextRequest(`${SITE}${path}`, { method }))

describe('captureHandoffLink', () => {
  it('moves the reference from the query to the fragment of the same pricing page', () => {
    const response = at(`/zh/pricing?buy=pro_monthly&ref=cafe-one&handoff=${TOKEN}`)
    expect(response?.status).toBe(307)
    expect(response?.headers.get('location')).toBe(`${SITE}/zh/pricing?buy=pro_monthly&ref=cafe-one#h=${TOKEN}`)
    expect(response?.headers.get('cache-control')).toBe('private, no-store')
    expect(response?.headers.get('referrer-policy')).toBe('no-referrer')
    expect(at(`/pricing?handoff=${TOKEN}&buy=pack_s`)?.headers.get('location')).toBe(`${SITE}/pricing?buy=pack_s#h=${TOKEN}`)
  })

  it('drops a malformed value without carrying anything over', () => {
    expect(at('/zh/pricing?buy=pro_monthly&handoff=svh_nope')?.headers.get('location')).toBe(`${SITE}/zh/pricing?buy=pro_monthly`)
  })

  it('leaves every other page, method and address alone', () => {
    expect(at('/zh/pricing?buy=pro_monthly')).toBeNull()
    expect(at(`/zh/login?handoff=${TOKEN}`)).toBeNull()
    expect(at(`/api/auth/handoff?handoff=${TOKEN}`)).toBeNull()
    expect(at(`/zh/pricing?handoff=${TOKEN}`, 'POST')).toBeNull()
  })
})

// proxy.ts cannot be imported here (its server modules), so its source is read, as in
// src/proxy-matcher.test.ts: the capture answers early, before any session work, cookie or referral.
describe('proxy.ts', () => {
  const source = readFileSync(join(process.cwd(), 'src', 'proxy.ts'), 'utf8')
  const early = /function earlyResponse[\s\S]*?\n}\n/.exec(source)?.[0] ?? ''

  it('runs captureHandoffLink in earlyResponse, and earlyResponse before anything else answers', () => {
    expect(early).toContain('captureHandoffLink(request)')
    const proxy = source.slice(source.indexOf('export async function proxy'))
    expect(proxy.indexOf('earlyResponse(request)')).toBeGreaterThan(-1)
    expect(proxy.indexOf('earlyResponse(request)')).toBeLessThan(proxy.indexOf('proxyGate('))
    expect(proxy.indexOf('earlyResponse(request)')).toBeLessThan(proxy.indexOf('visitorCookies('))
  })
})
