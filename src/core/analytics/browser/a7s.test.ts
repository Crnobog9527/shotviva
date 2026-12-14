import { afterEach, describe, expect, it, vi } from 'vitest'

import { a7sEvent, clearA7sStorage, consumeSignupMark } from './a7s'

function page(a7s?: unknown) {
  vi.stubGlobal('window', { location: { pathname: '/' }, a7s })
}

// A cookie jar shaped like document.cookie: writes add or (max-age=0) remove one name.
function cookieDoc(initial: string) {
  const jar = new Map(initial.split('; ').filter(Boolean).map((pair) => pair.split('=') as [string, string]))
  return {
    get cookie() {
      return [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    },
    set cookie(value: string) {
      const [pair = '', ...attrs] = value.split('; ')
      const [name = '', v = ''] = pair.split('=')
      if (attrs.includes('max-age=0')) jar.delete(name)
      else jar.set(name, v)
    },
  } as unknown as Document
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('a7sEvent', () => {
  it('sends plan events with flat properties and the page language', () => {
    const a7s = vi.fn()
    page(a7s)
    a7sEvent('upload', { size_bucket: '<1MB', compressed: true })
    expect(a7s).toHaveBeenCalledWith('upload', { size_bucket: '<1MB', compressed: true, locale: 'en' })
  })

  it('ignores names outside the plan, a missing script and a throwing one', () => {
    const a7s = vi.fn()
    page(a7s)
    a7sEvent('nav_timing', {})
    expect(a7s).not.toHaveBeenCalled()
    page(undefined)
    expect(() => a7sEvent('signup')).not.toThrow()
    page(() => {
      throw new Error('x')
    })
    expect(() => a7sEvent('signup')).not.toThrow()
  })
})

describe('consumeSignupMark', () => {
  it('sends the sign-up once and removes the mark', () => {
    const a7s = vi.fn()
    page(a7s)
    const doc = cookieDoc('other=1; sv_a7s_signup=google')
    consumeSignupMark(true, doc)
    consumeSignupMark(true, doc)
    expect(a7s).toHaveBeenCalledExactlyOnceWith('signup', { method: 'google', locale: 'en' })
    expect(doc.cookie).toBe('other=1')
  })

  it('carries the collection link the sign-up came from', () => {
    const a7s = vi.fn()
    page(a7s)
    consumeSignupMark(true, cookieDoc('sv_a7s_signup=email.abcdefghij12'))
    expect(a7s).toHaveBeenCalledWith('signup', { method: 'email', share_collection_id: 'abcdefghij12', locale: 'en' })
  })

  it('removes the mark without sending where cookies are not allowed', () => {
    const a7s = vi.fn()
    page(a7s)
    const doc = cookieDoc('sv_a7s_signup=email')
    consumeSignupMark(false, doc)
    expect(a7s).not.toHaveBeenCalled()
    expect(doc.cookie).toBe('')
  })
})

describe('clearA7sStorage', () => {
  it('removes the visitor id', () => {
    const removeItem = vi.fn()
    clearA7sStorage([{ removeItem } as unknown as Storage])
    expect(removeItem).toHaveBeenCalledWith('a7s_vid')
  })
})
