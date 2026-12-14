import type { NextFetchEvent, NextRequest } from 'next/server'

import { A7S_COLLECT_URL } from './collect'
import { PRIVATE_ROOTS } from './config'

// Automated clients (AI crawlers, assistants fetching a page live, other bots) to A7s, from the
// proxy (https://a7s.ai/docs/server-side.md, the Next.js template). They download the HTML and
// never run the script, so the browser tag never sees them. A7s classifies what arrives and drops
// what turns out to be a person.
//
// Never blocks and never fails a page: the send runs inside event.waitUntil with a five-second
// bound, every error is swallowed, and without A7S_SECRET_KEY nothing is sent. It changes no
// response, header or cache rule. Only the origin and path are reported (no query string): a
// private page (/join's invite token, /admin, the signed-in app) is cut to its section, the id of
// a share or result page masked, and the referrer reduced to its origin.

// The template's patterns, verbatim.
export const AUTOMATED =
  /bot|crawl|spider|slurp|scrap|fetch|preview|headless|python|curl|wget|http-?client|okhttp|axios|undici|go-http|java\/|ChatGPT|OpenAI|Claude|Anthropic|Perplexity|GoogleOther|Bytespider|meta-external|Mistral|cohere|DeepSeek/i
const ASSET = /\.(?:js|mjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|mp4|webm)$/i

const SEND_TIMEOUT_MS = 5_000
// /g/<job>, /s/t/<share>, /s/w/<share>, with or without /zh: the id becomes :id (as data-mask-paths).
const MASKED = /^((?:\/zh)?\/(?:g|s\/t|s\/w))\/[^/]+/

type Fetch = (input: string, init: RequestInit) => Promise<unknown>

export type A7sCrawlerHit = { t: number; u: string; ua: string; ip: string; r: string; st: number; sa?: string }

const isReported = (path: string): boolean => !path.startsWith('/api/') && !path.startsWith('/_next/') && !ASSET.test(path)

// The path as reported: a private page cut to its section (as the browser filter does, so an org
// invite token never leaves), else share and result ids as :id.
export function reportedPath(path: string): string {
  const [, zh = '', rest = '/'] = /^(\/zh)?(\/.*)?$/.exec(path) ?? []
  const root = PRIVATE_ROOTS.find((r) => rest === r || rest.startsWith(`${r}/`))
  return root ? `${zh}${root}` : path.replace(MASKED, '$1/:id')
}

function refOrigin(value: string | null): string {
  if (!value) return ''
  try {
    return new URL(value).origin
  } catch {
    return ''
  }
}

// Vercel sets x-forwarded-for itself (the client address first); the template trusts it there.
function clientIp(headers: Headers): string | undefined {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined
}

export function crawlerHitOf(request: Pick<NextRequest, 'headers'> & { nextUrl: { origin: string; pathname: string } }, now = Date.now()): A7sCrawlerHit | null {
  const ua = request.headers.get('user-agent') ?? ''
  const path = request.nextUrl.pathname
  const ip = clientIp(request.headers)
  if (!ip || !AUTOMATED.test(ua) || !isReported(path)) return null
  const hit: A7sCrawlerHit = {
    t: Math.floor(now / 1000),
    u: `${request.nextUrl.origin}${reportedPath(path)}`,
    ua,
    ip,
    r: refOrigin(request.headers.get('referer')),
    // The page has not been rendered yet.
    st: 0,
  }
  const signature = request.headers.get('signature-agent')
  if (signature && signature.length <= 256 && !/[\x00-\x1f]/.test(signature)) hit.sa = signature
  return hit
}

export function reportA7sCrawler(request: NextRequest, event: Pick<NextFetchEvent, 'waitUntil'> | undefined, readSecret: () => string | undefined, doFetch: Fetch = fetch): void {
  try {
    if (!event) return
    // Most requests are people: the environment is read only for the automated ones.
    const hit = crawlerHitOf(request)
    if (!hit) return
    const secret = readSecret()
    if (!secret) return
    event.waitUntil(
      Promise.resolve()
        .then(() =>
          doFetch(A7S_COLLECT_URL, {
            method: 'POST',
            headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
            body: JSON.stringify({ events: [hit] }),
            signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
          }),
        )
        .catch(() => {}),
    )
  } catch {
    // Reporting must never fail the page.
  }
}
