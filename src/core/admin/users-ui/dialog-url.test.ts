import { describe, expect, it } from 'vitest'

import { browserHistory, closeUser, openUser, ownsEntry, selectUserTab, type HistoryPort } from './dialog-history'
import { isPlainClick, userTabFrom, withoutUser, withUser, withUserTab } from './dialog-url'

const ID = '3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d'
const JOB = '0b6f3f0e-5d1c-4c47-9a49-6a3f6f8d2e11'

describe('user dialog address (T77)', () => {
  it('adds and removes ?user= and ?userJob=, keeping the page and its filters', () => {
    expect(withUser('/admin/jobs?status=failed', ID)).toBe(`/admin/jobs?status=failed&user=${ID}`)
    expect(withUser(`/admin/users?user=${JOB}&userJob=${JOB}`, ID)).toBe(`/admin/users?user=${ID}`)
    expect(withUser('/admin/jobs', ID, JOB)).toBe(`/admin/jobs?user=${ID}&userJob=${JOB}`)
    expect(withoutUser(`https://shotviva.com/admin/orders?user=${ID}&userJob=${JOB}&page=2#x`)).toBe('/admin/orders?page=2#x')
  })

  it('keeps the tab in ?utab=, the first tab without it', () => {
    expect(userTabFrom('ledger', null)).toBe('ledger')
    expect(userTabFrom(null, null)).toBe('overview')
    expect(userTabFrom('nope', null)).toBe('overview')
    // A lookup that landed on one job opens on 出图记录, where that job is highlighted.
    expect(userTabFrom(null, JOB)).toBe('jobs')
    expect(userTabFrom('overview', JOB)).toBe('overview')
    expect(withUserTab(`/admin/users?user=${ID}`, 'payments', null)).toBe(`/admin/users?user=${ID}&utab=payments`)
    expect(withUserTab(`/admin/users?user=${ID}&utab=payments`, 'overview', null)).toBe(`/admin/users?user=${ID}`)
    expect(withUserTab(`/admin/users?user=${ID}&userJob=${JOB}`, 'overview', JOB)).toBe(`/admin/users?user=${ID}&userJob=${JOB}&utab=overview`)
    // Another user, or closing, drops the tab.
    expect(withUser(`/admin/users?user=${JOB}&utab=ledger`, ID)).toBe(`/admin/users?user=${ID}`)
    expect(withoutUser(`/admin/users?q=a&user=${ID}&utab=ledger`)).toBe('/admin/users?q=a')
  })

  it('opens in place only on a plain left click', () => {
    const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }
    expect(isPlainClick(click)).toBe(true)
    expect(isPlainClick({ ...click, metaKey: true })).toBe(false)
    expect(isPlainClick({ ...click, button: 1 })).toBe(false)
  })
})

function fakeHistory(href: string, state: unknown = null) {
  const calls: string[] = []
  let current = { href: new URL(href, 'https://shotviva.com').href, state }
  const port: HistoryPort = {
    href: () => current.href,
    state: () => current.state,
    push: (next, url) => {
      calls.push(`push ${url}`)
      current = { href: new URL(url, current.href).href, state: next }
    },
    replace: (next, url) => {
      calls.push(`replace ${url}`)
      current = { href: new URL(url, current.href).href, state: next }
    },
    back: () => calls.push('back'),
  }
  return { port, calls, state: () => current.state }
}

describe('user dialog history', () => {
  it('pushes one marked entry on open and steps back over it on close', () => {
    const { port, calls, state } = fakeHistory('/admin/users?tier=max')
    openUser(port, ID)
    expect(ownsEntry(state())).toBe(true)
    openUser(port, JOB)
    closeUser(port)
    expect(calls).toEqual([`push /admin/users?tier=max&user=${ID}`, `replace /admin/users?tier=max&user=${JOB}`, 'back'])
  })

  it('drops ?user= in place when the dialog came with the address (a lookup, a shared link)', () => {
    const { port, calls } = fakeHistory(`/admin/users?q=a&user=${ID}`)
    closeUser(port)
    expect(calls).toEqual(['replace /admin/users?q=a'])
  })

  it('switches tabs in place, so back still closes the dialog', () => {
    const { port, calls, state } = fakeHistory('/admin/users')
    openUser(port, ID)
    selectUserTab(port, 'ledger', null)
    expect(ownsEntry(state())).toBe(true)
    closeUser(port)
    expect(calls).toEqual([`push /admin/users?user=${ID}`, `replace /admin/users?user=${ID}&utab=ledger`, 'back'])
  })

  // Next's patched history (app-router.js): a state carrying its own __NA mark is taken for one of
  // its own calls, so useSearchParams keeps the old address. Every entry it stores gets the mark.
  function nextHistory(href: string) {
    const seen = { href: new URL(href, 'https://shotviva.com').href }
    let current = { href: seen.href, state: { __NA: true } as unknown }
    const write = (next: unknown, url: string) => {
      const own = typeof next === 'object' && next !== null && ('__NA' in next || '_N' in next)
      current = { href: new URL(url, current.href).href, state: own ? next : { ...(next as object | null), __NA: true } }
      if (!own) seen.href = current.href
    }
    const port: HistoryPort = { href: () => current.href, state: () => current.state, push: write, replace: write, back: () => {} }
    return { port, searchParams: () => new URL(seen.href).searchParams, state: () => current.state }
  }

  it('moves useSearchParams to the clicked tab on every page that opens the dialog', () => {
    for (const page of ['/admin/gallery', '/admin/users?tier=max', '/admin/jobs?status=failed']) {
      const { port, searchParams, state } = nextHistory(page)
      openUser(port, ID, JOB)
      for (const tab of ['ledger', 'payments', 'channels', 'other', 'jobs', 'overview'] as const) {
        selectUserTab(port, tab, JOB)
        expect(userTabFrom(searchParams().get('utab'), searchParams().get('userJob'))).toBe(tab)
        expect(ownsEntry(state())).toBe(true)
      }
    }
  })

  it('moves useSearchParams on a deep link too (an entry the dialog did not push)', () => {
    const { port, searchParams, state } = nextHistory(`/admin/users?user=${ID}`)
    selectUserTab(port, 'ledger', null)
    expect(searchParams().get('utab')).toBe('ledger')
    expect(ownsEntry(state())).toBe(false)
  })

  it('reads the real browser history', () => {
    expect(typeof browserHistory.back).toBe('function')
  })
})
