import { describe, expect, it } from 'vitest'

import { signupGeoOf } from './signup-geo'

describe('signupGeoOf', () => {
  it('reads Vercel geo headers and decodes the city', () => {
    const geo = signupGeoOf(new Headers({ 'x-vercel-ip-country': 'us', 'x-vercel-ip-country-region': 'CA', 'x-vercel-ip-city': 'San%20Francisco' }))
    expect(geo).toEqual({ country: 'US', region: 'CA', city: 'San Francisco' })
  })

  it('drops malformed values and answers null without any', () => {
    expect(signupGeoOf(new Headers({ 'x-vercel-ip-country': 'USA', 'x-vercel-ip-country-region': 'x-y', 'x-vercel-ip-city': '%E0%A4%A' }))).toEqual({ country: null, region: null, city: '%E0%A4%A' })
    expect(signupGeoOf(new Headers())).toBeNull()
  })
})
