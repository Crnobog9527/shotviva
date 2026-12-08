import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'

import { GET } from './route'

const ask = async (cookie?: string) => {
  const response = GET(new NextRequest('https://shotviva.com/api/referral', { headers: cookie ? { cookie } : {} }))
  expect(response.headers.get('cache-control')).toContain('no-store')
  return response.json()
}

describe('GET /api/referral', () => {
  it('answers the slug of the caller’s current sv_ref cookie only', async () => {
    const now = Math.floor(Date.now() / 1000)
    expect(await ask(`sv_ref=cafe-one.${now}`)).toEqual({ ref: 'cafe-one' })
    expect(await ask(`sv_ref=cafe-one.${now - 16 * 86_400}`)).toEqual({ ref: null })
    expect(await ask('sv_ref=not%20a%20slug')).toEqual({ ref: null })
    expect(await ask()).toEqual({ ref: null })
  })
})
