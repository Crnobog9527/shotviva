// Next 16.4.5 adapter. router.prefetch fans out into a tree plus segment requests.
// Use the same single Flight request and static cache writes as an uncached soft
// navigation (app-router-state.js), without dispatching or committing navigation.
// Recheck the cold request count and the warm click on every Next upgrade.
import { getCurrentAppRouterState } from 'next/dist/client/components/app-router-instance'
import { fetchServerResponse } from 'next/dist/client/components/router-reducer/fetch-server-response'
import { segmentCacheMap, spawnStaticStageCacheWrite } from 'next/dist/client/components/segment-cache/cache'
import { createCacheKey } from 'next/dist/client/components/segment-cache/cache-key'
import { createNavigationSeed } from 'next/dist/client/components/segment-cache/decode-server-response'
import { discoverKnownRoute } from 'next/dist/client/components/segment-cache/optimistic-routes'

import { hasSessionCookie } from '@/core/auth/session-hint'

function stopped(signal: AbortSignal) {
  return signal.aborted || hasSessionCookie(document.cookie)
}

export async function warmStaticPage(path: string, signal: AbortSignal) {
  const state = getCurrentAppRouterState()
  if (!state || stopped(signal)) return false
  const { tree, nextUrl } = state
  const url = new URL(path, location.origin)
  const result = await fetchServerResponse(url, { flightRouterState: tree, nextUrl, signal })
  if (stopped(signal) || getCurrentAppRouterState() !== state) return false
  if (typeof result === 'string' || result.canonicalUrl.href !== url.href || result.isResponsePartial) return false
  const { staticStageResponse, renderedSearch, responseHeaders, transportData } = result
  if (!staticStageResponse || !transportData) return false

  const now = Date.now()
  const key = createCacheKey(url.href, nextUrl)
  const seed = createNavigationSeed(now, tree, transportData, null, false, null, renderedSearch, null, result.dynamicStaleTime)
  discoverKnownRoute(now, path, key.search, nextUrl, null, seed.root, result.couldBeIntercepted, path, seed.renderedSearch, result.supportsPerSegmentPrefetching, false)
  spawnStaticStageCacheWrite(now, staticStageResponse, false, responseHeaders, tree, renderedSearch, segmentCacheMap)
  return true
}
