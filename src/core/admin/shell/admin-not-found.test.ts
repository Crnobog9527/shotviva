import { existsSync, readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { decide, gateFor } from '@/core/auth/proxy-gates'

import { AdminNotFound } from './admin-not-found'

const ADMIN_DIR = 'src/app/[locale]/(app)/admin'
const MISSING = ['/admin/orgs/00000000-0000-4000-8000-000000000000', '/admin/codes/nope', '/admin/nope/deeper']
const person = (role: 'user' | 'admin') => ({ id: 'u', email: null, phone: null, role, verified: true, banned: false, locale: null, onboarding: { wishlistSeen: false, wishlistHintSeen: false } })

describe("the admin's own not-found page", () => {
  it('is in Chinese with a way back to 工作台, and is not the customer page', () => {
    const html = renderToStaticMarkup(createElement(AdminNotFound))
    expect(html).toContain('找不到这一页')
    expect(html).toContain('href="/admin"')
    expect(html).not.toMatch(/Browse templates|Page not found/)
  })

  it('sits in the admin segment, so it renders inside the admin layout', () => {
    expect(existsSync(`${ADMIN_DIR}/not-found.tsx`)).toBe(true)
    expect(readFileSync(`${ADMIN_DIR}/not-found.tsx`, 'utf8')).toContain('AdminNotFound')
  })

  // The page above must never be how a visitor or a member learns that /admin exists. They are
  // turned away by the proxy, before any layout or page renders, on missing records too.
  it('is never reached by a visitor or a non-admin: the proxy still answers 404 first', () => {
    for (const path of MISSING) {
      expect(gateFor(path), path).toBe('admin')
      expect(decide('admin', null, path, ''), `${path} visitor`).toBe('not_found')
      expect(decide('admin', person('user'), path, ''), `${path} member`).toBe('not_found')
      expect(decide('admin', { ...person('admin'), banned: true }, path, ''), `${path} banned admin`).toBe('not_found')
      expect(decide('admin', person('admin'), path, ''), `${path} admin`).toBe('pass')
    }
  })

  it('keeps the role check in the layout, outside this page', () => {
    const layout = readFileSync(`${ADMIN_DIR}/layout.tsx`, 'utf8')
    expect(layout).toMatch(/const admin = await requireAdmin\(\)/)
    expect(layout.indexOf('await requireAdmin()')).toBeLessThan(layout.indexOf('<AdminShell'))
  })
})
