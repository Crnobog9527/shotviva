import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { onTab, pendingTab } from './tab-pending'

describe('tab pending', () => {
  it('is pending only until the router lands on the tab or under it', () => {
    const photos = { href: '/photos', seq: 1 }
    expect(pendingTab(photos, '/account')).toBe(photos)
    expect(pendingTab(photos, '/photos')).toBeNull()
    expect(pendingTab(photos, '/photos/abc')).toBeNull()
    expect(pendingTab(null, '/account')).toBeNull()
  })

  it('matches a tab by path segment, not by prefix', () => {
    expect(onTab('/generate/batch', '/generate')).toBe(true)
    expect(onTab('/generated', '/generate')).toBe(false)
  })
})

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

// 2026-12-07: a tab tapped before its App Shell was in the router cache answered nothing for 1-5 s
// on a mainland phone. The bar's links keep their shell prefetch through Create's hold, the bar
// marks a tapped tab at once, and the layout's page area shows that tab's outline meanwhile.
describe('tab bar answers a tap before the network does', () => {
  it('tab links prefetch through the hold and mark themselves pending on click', () => {
    const bar = read('src/core/app-shell/tab-bar.tsx')
    expect(bar).toMatch(/prefetchWhileHeld\n/)
    expect(bar).toMatch(/setTabPending\(/)
  })

  it('the app layout draws the outline ahead of the page, in its own Suspense', () => {
    expect(read('src/app/[locale]/(app)/layout.tsx')).toMatch(/<Suspense fallback=\{null\}>\s*<TabPendingOutline tabs=[^\n]*\n\s*<\/Suspense>\s*\{children\}/)
    expect(read('src/app/globals-body.css')).toMatch(/main > \[data-route-loading\] ~ \* \{ display: none; \}/)
  })

  it('the wordmark does not prefetch the landing page', () => {
    expect(read('src/core/app-shell/wordmark.tsx')).toMatch(/prefetch=\{false\}/)
  })
})
