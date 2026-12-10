// One warm request for an edge cache (asia-warm.ts, share-warm.ts): a page asked for like a
// signed-out phone browser, no cookie, reporting only the status and cache headers.

// A phone browser, the kind of visitor this is for (the pages do not vary on the user agent).
const USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
// Within the cron routes' maxDuration (asia-warm.ts adds its own budget on top).
const TIMEOUT_MS = 8_000

// A page to ask for: as a document, or (rsc) as the payload a client-side navigation fetches.
// secret: the path is a share link, whose id is the key to it (share-warm.ts): it is asked for
// but never reported back or logged.
export type WarmTarget = { path: string; rsc?: boolean; secret?: boolean }

export type WarmResult = {
  path: string
  rsc: boolean
  status: number | null
  cache: string | null
  age: string | null
  // The edge location that answered: the first part of x-vercel-id (e.g. "hkg1").
  edge: string | null
  ms: number
}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>

// The value of the `_rsc` query a payload request carries. On production the edge answers every
// `_rsc` value and router-state header of a path from one cached payload: a cold page warmed with
// exactly this request (PRERENDER, age 0) answered a real browser click a moment later, whose
// `_rsc` hash and Next-Router-State-Tree / Next-Url headers differed, as HIT with age 2 (hkg1,
// 2026-12-10, /zh/blog/how-to-photograph-food; same entry, by its age, on four more pages). Public
// pages have no link prefetching and partialPrefetching is off, so a click asks for this full
// payload, never a segment prefetch entry. This value only marks the warm requests in the logs.
const RSC_QUERY = '_rsc=asiawarm'

function warmRequest(origin: string, target: WarmTarget): [string, RequestInit] {
  const language = target.path === '/zh' || target.path.startsWith('/zh/') ? 'zh-CN,zh;q=0.9' : 'en-US,en;q=0.9'
  const headers: Record<string, string> = { 'user-agent': USER_AGENT, 'accept-encoding': 'br, gzip', 'accept-language': language }
  if (target.rsc) headers.rsc = '1'
  else headers.accept = 'text/html'
  const url = origin + target.path + (target.rsc ? `${target.path.includes('?') ? '&' : '?'}${RSC_QUERY}` : '')
  return [url, { headers, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) }]
}

// One warm request; its body is read and dropped, so the edge completes the transfer. Never throws.
export async function warmOne(origin: string, target: WarmTarget, fetcher: Fetch = fetch): Promise<Omit<WarmResult, 'path' | 'rsc'>> {
  const started = performance.now()
  try {
    const response = await fetcher(...warmRequest(origin, target))
    const ms = Math.round(performance.now() - started)
    await response.arrayBuffer().catch(() => undefined)
    return {
      status: response.status,
      cache: response.headers.get('x-vercel-cache'),
      age: response.headers.get('age'),
      edge: response.headers.get('x-vercel-id')?.split('::')[0] ?? null,
      ms,
    }
  } catch {
    return { status: null, cache: null, age: null, edge: null, ms: Math.round(performance.now() - started) }
  }
}

