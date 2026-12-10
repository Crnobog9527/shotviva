import { describe, expect, it } from 'vitest'
import { pageLeft } from './nav-from'

describe('pageLeft', () => {
  it('reads a click from the address, correcting a stale remembered path', () => {
    // Remembered /zh/pricing, but the visitor is on /zh/account (a landing nobody watched:
    // hidden tab, replaceState). The click leaves /zh/account.
    expect(pageLeft('push', '/zh/account', '/zh/pricing')).toEqual({ from: '/zh/account', remember: '/zh/account' })
    expect(pageLeft('replace', '/zh/account', '/zh/pricing')).toEqual({ from: '/zh/account', remember: '/zh/account' })
  })

  it('reads back / forward from the remembered path (the address has already changed)', () => {
    expect(pageLeft('traverse', '/zh', '/zh/pricing')).toEqual({ from: '/zh/pricing', remember: '/zh/pricing' })
  })

  it('falls back to the address for back / forward before anything was remembered', () => {
    expect(pageLeft('traverse', '/zh', null)).toEqual({ from: '/zh', remember: '/zh' })
  })
})
