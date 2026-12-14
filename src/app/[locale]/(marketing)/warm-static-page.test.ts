import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { warmStaticPage } from './warm-static-page'

const router = vi.hoisted(() => ({
  getCurrentAppRouterState: vi.fn(),
  fetchServerResponse: vi.fn(),
  createNavigationSeed: vi.fn(),
  spawnStaticStageCacheWrite: vi.fn(),
  discoverKnownRoute: vi.fn(),
  segmentCacheMap: {},
}))

vi.mock('next/dist/client/components/app-router-instance', () => router)
vi.mock('next/dist/client/components/router-reducer/fetch-server-response', () => router)
vi.mock('next/dist/client/components/segment-cache/cache', () => router)
vi.mock('next/dist/client/components/segment-cache/decode-server-response', () => router)
vi.mock('next/dist/client/components/segment-cache/optimistic-routes', () => router)

const url = new URL('https://example.org/zh/login')
const response = { canonicalUrl: url, staticStageResponse: {}, transportData: {}, renderedSearch: '' }
const state = { tree: {}, nextUrl: '/zh' }

beforeEach(() => {
  vi.stubGlobal('location', { origin: url.origin })
  vi.stubGlobal('document', { cookie: '' })
  router.getCurrentAppRouterState.mockReturnValue(state)
  router.fetchServerResponse.mockResolvedValue(response)
  router.createNavigationSeed.mockReturnValue({ root: {}, renderedSearch: '' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('uses the current tree once and caches the static response', async () => {
  const { signal } = new AbortController()
  expect(await warmStaticPage(url.pathname, signal)).toBe(true)
  expect(router.fetchServerResponse).toHaveBeenCalledExactlyOnceWith(url, { flightRouterState: state.tree, nextUrl: '/zh', signal })
  expect(router.discoverKnownRoute).toHaveBeenCalledOnce()
  expect(router.spawnStaticStageCacheWrite).toHaveBeenCalledOnce()
})

it.each([
  '/zh/account',
  { ...response, canonicalUrl: new URL('/zh/account', url) },
  { ...response, isResponsePartial: true },
  { ...response, staticStageResponse: null },
])('does not cache redirects, partial or non-static responses', async (result) => {
  router.fetchServerResponse.mockResolvedValue(result)
  expect(await warmStaticPage(url.pathname, new AbortController().signal)).toBe(false)
  expect(router.discoverKnownRoute).not.toHaveBeenCalled()
  expect(router.spawnStaticStageCacheWrite).not.toHaveBeenCalled()
})

it.each(['abort', 'navigate', 'sign in'])('discards a response after %s', async (change) => {
  const controller = new AbortController()
  const pending = warmStaticPage(url.pathname, controller.signal)
  if (change === 'abort') controller.abort()
  if (change === 'navigate') router.getCurrentAppRouterState.mockReturnValue({ ...state })
  if (change === 'sign in') document.cookie = 'sb-example-auth-token=present'
  expect(await pending).toBe(false)
  expect(router.discoverKnownRoute).not.toHaveBeenCalled()
  expect(router.spawnStaticStageCacheWrite).not.toHaveBeenCalled()
})
