import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'

import { serverEnv } from '@/core/env'
import { localizePath } from '@/core/i18n'
import { LOCALES } from '@/core/i18n/locales'
import { logger } from '@/core/logger'
import { appOrigin } from '@/core/site-url'

import { warmOne } from './warm-request'

// Share pages (/s/t template collections, /s/w work collections) have no copy at the edge until
// someone opens them, and the first visitor waits for the whole page to be made: TTFB 1.9-2.3 s
// from Hong Kong on that first visit against 0.2 s after it (production, 2026-12-10). A share link
// is usually opened once or twice, by the people it was sent to, so that first visit is most of
// the visits. Two warm-ups:
//   - right after a link is made, the page is asked for once from the server that made it
//     (warmSharePage), which fills the origin's copy and the US edge;
//   - the Asian cron (asia-warm.ts) asks for the links made in the last week from inside Hong Kong
//     and Singapore, where mainland visitors arrive (recentSharePaths).
//
// What gets cached is unchanged by this: both pages read their share after connection(), so the
// stored part is the page's frame only (the site's header and footer, signed-out), never the
// share's title, note, works or templates, and never a visitor's session; those stream from the
// function on every visit (x-vercel-id hkg1::sfo1 on a HIT). A revoked link therefore stops at
// once, as before. The warm requests send no cookie and no ?ref=, so no referral is recorded.
//
// A share link's id is the key to it: it is never logged or returned (asia-warm.ts reports these
// paths as /s/t/…).

export const SHARE_WARM_DAYS = 7
// The newest live links of each kind; each is asked for in both languages (the link's language is
// not stored), so at most 2 × 4 × 2 = 16 requests per run. Production made 10 links in all by
// 2026-12-10.
export const SHARE_WARM_PER_KIND = 4

const KINDS = [
  { table: 'template_shares', path: (id: string) => `/s/t/${id}` },
  { table: 'work_shares', path: (id: string) => `/s/w/${id}` },
] as const

// The share pages to warm, both languages, newest first. Live links only: a revoked one shows a
// short "not available" page that nobody is waiting for.
export async function recentSharePaths(db: SupabaseClient, now = new Date()): Promise<string[]> {
  const since = new Date(now.getTime() - SHARE_WARM_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const lists = await Promise.all(
    KINDS.map(async (kind) => {
      const { data, error } = await db
        .from(kind.table)
        .select('id')
        .gte('created_at', since)
        .is('revoked_at', null)
        .order('created_at', { ascending: false })
        .limit(SHARE_WARM_PER_KIND)
        .returns<{ id: string }[]>()
      if (error) throw new Error(`${kind.table} read failed`, { cause: error })
      return (data ?? []).map((row) => kind.path(row.id))
    }),
  )
  return lists.flat().flatMap((path) => LOCALES.map((locale) => localizePath(path, locale)))
}

// Ask once for a share page that was just made (path with its language prefix, no query), after
// the response has gone out so the person making the link waits for nothing. Production only:
// previews have no traffic to warm for. Never throws.
export function warmSharePage(path: string) {
  if (serverEnv().VERCEL_ENV !== 'production') return
  after(async () => {
    const result = await warmOne(appOrigin, { path, secret: true })
    if (result.status !== 200) logger.warn('cdn.share_warm_failed', { kind: path.includes('/s/w/') ? 'work' : 'template', status: result.status })
  })
}
