import { describe, expect, it } from 'vitest'

import { A7S_EVENTS, A7S_FILTER, A7S_MASK_PATHS, a7sFilterSource, a7sProps, isA7sEvent } from './config'

type Event = { name: string; url: string; referrer?: string; props?: Record<string, unknown> }
type Filter = (event: Event) => Event | null

// Runs the head script's filter against a stand-in for the page.
function filterFor(page: { host?: string; consent?: string | null; cookie?: string; throwsStorage?: boolean }) {
  const storage = new Map<string, string>([['a7s_vid', 'abc']])
  if (page.consent) storage.set('sv_analytics_consent', page.consent)
  const localStorage = {
    getItem: (key: string) => {
      if (page.throwsStorage) throw new Error('blocked')
      return storage.get(key) ?? null
    },
    removeItem: (key: string) => void storage.delete(key),
  }
  const win: Record<string, unknown> = {}
  const location = { hostname: page.host ?? 'shotviva.com' }
  const document = { cookie: page.cookie ?? '' }
  new Function('window', 'location', 'document', 'localStorage', 'URL', a7sFilterSource())(win, location, document, localStorage, URL)
  return { filter: win[A7S_FILTER] as Filter, storage }
}

const open = { cookie: 'x=1; sv_analytics_region=open' }
const at = (path: string, name = 'pageview'): Event => ({ name, url: `https://shotviva.com${path}` })

describe('the head filter', () => {
  it('passes a public page view outside Europe', () => {
    const { filter } = filterFor(open)
    expect(filter(at('/pricing'))).toEqual(at('/pricing'))
    expect(filter(at('/zh/blog/a'))?.url).toBe('https://shotviva.com/zh/blog/a')
  })

  it('sends nothing from another host (previews, test sites, localhost)', () => {
    expect(filterFor({ ...open, host: 'qa-user.shotviva.com' }).filter(at('/'))).toBeNull()
    expect(filterFor({ ...open, host: 'localhost' }).filter(at('/'))).toBeNull()
  })

  it('follows the consent rule: the answer wins, else the region', () => {
    expect(filterFor({ cookie: '' }).filter(at('/'))).toBeNull()
    expect(filterFor({ cookie: '', consent: 'accepted' }).filter(at('/'))).not.toBeNull()
    expect(filterFor({ ...open, consent: 'necessary' }).filter(at('/'))).toBeNull()
    expect(filterFor({ cookie: 'sv_analytics_region=openx' }).filter(at('/'))).toBeNull()
  })

  it('reads the answer from its cookie when storage cannot be read or holds none', () => {
    expect(filterFor({ cookie: 'sv_analytics_region=open; sv_analytics_consent=necessary', throwsStorage: true }).filter(at('/'))).toBeNull()
    expect(filterFor({ cookie: 'sv_analytics_region=open; sv_analytics_consent=necessary' }).filter(at('/'))).toBeNull()
    expect(filterFor({ cookie: 'sv_analytics_consent=accepted', throwsStorage: true }).filter(at('/'))).not.toBeNull()
    expect(filterFor({ cookie: 'sv_analytics_region=open', throwsStorage: true }).filter(at('/'))).not.toBeNull()
  })

  it('removes the stored visitor id when nothing may be sent', () => {
    const { filter, storage } = filterFor({ cookie: '' })
    filter(at('/'))
    expect(storage.has('a7s_vid')).toBe(false)
  })

  it('drops page views of private pages and cuts a custom event there to its section', () => {
    const { filter } = filterFor(open)
    expect(filter(at('/admin'))).toBeNull()
    expect(filter(at('/zh/generate/abc'))).toBeNull()
    expect(filter(at('/join/org/secret-token'))).toBeNull()
    expect(filter(at('/generate/abc?x=1', 'checkout_start'))?.url).toBe('https://shotviva.com/generate')
    expect(filter(at('/zh/photos/123', 'generate'))?.url).toBe('https://shotviva.com/zh/photos')
    expect(filter(at('/administrator'))).not.toBeNull()
    expect(filter(at('/zhx/admin'))).not.toBeNull()
  })

  it('cancels the event on any error', () => {
    expect(filterFor({ ...open }).filter({ name: 'pageview', url: 'not a url' })).toBeNull()
  })
})

describe('properties and names', () => {
  it('keeps the approved plan only', () => {
    expect(A7S_EVENTS).toHaveLength(12)
    expect(isA7sEvent('signup')).toBe(true)
    expect(isA7sEvent('nav_timing')).toBe(false)
    expect(isA7sEvent('pageview')).toBe(false)
  })

  it('flattens to at most 16 short values and leaves out empties', () => {
    const props = a7sProps({ a: null, b: undefined, c: '', d: ['x', 'y'], e: { on: true }, f: 'z'.repeat(300), g: Number.NaN, h: 2 }, { locale: 'zh' })
    expect(props).toEqual({ d: 'x,y', e: 'on:true', f: 'z'.repeat(256), h: 2, locale: 'zh' })
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, i]))
    expect(Object.keys(a7sProps(many))).toHaveLength(16)
  })

  it('masks the ids of share and result pages in both languages', () => {
    expect(A7S_MASK_PATHS.split(',')).toEqual(['/g/:id', '/s/t/:id', '/s/w/:id', '/zh/g/:id', '/zh/s/t/:id', '/zh/s/w/:id'])
  })
})
