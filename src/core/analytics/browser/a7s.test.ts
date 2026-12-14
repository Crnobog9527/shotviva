// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { a7sEvent, clearA7sStorage, consumeSignupMark } from './a7s'

afterEach(() => {
  delete (window as Window & { a7s?: unknown }).a7s
  document.cookie = 'sv_a7s_signup=; max-age=0; path=/'
})

describe('a7sEvent', () => {
  it('sends plan events with flat properties and the page language', () => {
    const a7s = vi.fn()
    Object.assign(window, { a7s })
    a7sEvent('upload', { size_bucket: 'lt_1mb', compressed: true })
    expect(a7s).toHaveBeenCalledWith('upload', { size_bucket: 'lt_1mb', compressed: true, locale: 'en' })
  })

  it('ignores names outside the plan, a missing script and a throwing one', () => {
    const a7s = vi.fn()
    Object.assign(window, { a7s })
    a7sEvent('nav_timing', {})
    expect(a7s).not.toHaveBeenCalled()
    delete (window as Window & { a7s?: unknown }).a7s
    expect(() => a7sEvent('signup')).not.toThrow()
    Object.assign(window, { a7s: () => { throw new Error('x') } })
    expect(() => a7sEvent('signup')).not.toThrow()
  })
})

describe('consumeSignupMark', () => {
  it('sends the sign-up once and removes the mark', () => {
    const a7s = vi.fn()
    Object.assign(window, { a7s })
    document.cookie = 'sv_a7s_signup=google; path=/'
    consumeSignupMark(true)
    consumeSignupMark(true)
    expect(a7s).toHaveBeenCalledExactlyOnceWith('signup', { method: 'google', locale: 'en' })
    expect(document.cookie).not.toContain('sv_a7s_signup')
  })

  it('carries the collection link the sign-up came from', () => {
    const a7s = vi.fn()
    Object.assign(window, { a7s })
    document.cookie = 'sv_a7s_signup=email.abcdefghij12; path=/'
    consumeSignupMark(true)
    expect(a7s).toHaveBeenCalledWith('signup', { method: 'email', share_collection_id: 'abcdefghij12', locale: 'en' })
  })

  it('removes the mark without sending where cookies are not allowed', () => {
    const a7s = vi.fn()
    Object.assign(window, { a7s })
    document.cookie = 'sv_a7s_signup=email; path=/'
    consumeSignupMark(false)
    expect(a7s).not.toHaveBeenCalled()
    expect(document.cookie).not.toContain('sv_a7s_signup')
  })
})

describe('clearA7sStorage', () => {
  it('removes the visitor id', () => {
    localStorage.setItem('a7s_vid', 'x')
    clearA7sStorage([localStorage])
    expect(localStorage.getItem('a7s_vid')).toBeNull()
  })
})
