import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import type { A7sFilter, A7sRow } from './a7s-read'
import type { Window } from './range'

// /admin/analytics' 「模板合集分享」 (ARCHITECTURE §5.1g): links made, by whom and how many revoked,
// from the database; opens, sign-up taps and sign-ups from A7s, where the page's events go
// (template_collection_open, template_collection_signup_start, signup.share_collection_id). A7s
// counts days in its site's time zone; the database counts in the page's Beijing-day window.

export const TOP_COLLECTIONS = 10
export const COLLECTION_EVENTS = ['template_collection_open', 'template_collection_signup_start'] as const
export const COLLECTION_FILTERS: A7sFilter[] = COLLECTION_EVENTS.map((name) => `event:is:${name}` as const)
export const SIGNUP_FILTERS: A7sFilter[] = ['event:is:signup']

export type Counted = { visitors: number | null; events: number | null }
export type TopCollection = { id: string; title: string | null; visitors: number | null; signups: number | null }
export type A7sCollections =
  | { status: 'unconfigured' }
  | { status: 'failed' }
  | { status: 'ok'; opens: Counted; signupStarts: Counted; signups: number | null; top: TopCollection[] }
export type CollectionLinks = { links: number; creators: number; revoked: number }
export type CollectionStats = CollectionLinks & { a7s: A7sCollections }

const NONE: Counted = { visitors: 0, events: 0 }
const COLLECTION_ID = /^[a-z0-9]{12}$/

const statsRow = z.object({ links: z.coerce.number(), creators: z.coerce.number(), revoked: z.coerce.number() })

export async function loadCollectionLinks(admin: SupabaseClient, window: Window): Promise<CollectionLinks> {
  const { data, error } = await admin.rpc('admin_template_share_stats', { p_start: window.start, p_end: window.end })
  if (error) throw new Error('template share stats failed', { cause: error })
  return statsRow.parse((data as unknown[])[0] ?? { links: 0, creators: 0, revoked: 0 })
}

// For dim=event A7s gives people (visitors) and how many times the event was sent (pageviews).
const eventOf = (events: readonly A7sRow[], name: string): Counted => {
  const row = events.find((item) => item.key === name)
  return row ? { visitors: row.visitors, events: row.pageviews } : NONE
}

export const collectionIds = (rows: readonly A7sRow[]) => rows.map((row) => row.key).filter((id) => COLLECTION_ID.test(id)).slice(0, TOP_COLLECTIONS)

// events: the event breakdown; byCollection: collection_id values on the two collection events;
// signups: share_collection_id values on signup (each row is one collection link).
export function shapeA7s(events: readonly A7sRow[], byCollection: readonly A7sRow[], signups: readonly A7sRow[], titles: ReadonlyMap<string, string | null>): A7sCollections {
  const signupsBy = new Map(signups.map((row) => [row.key, row.visitors]))
  const top = byCollection
    .filter((row) => COLLECTION_ID.test(row.key))
    .slice(0, TOP_COLLECTIONS)
    .map((row) => ({ id: row.key, title: titles.get(row.key) ?? null, visitors: row.visitors, signups: signupsBy.get(row.key) ?? 0 }))
  return {
    status: 'ok',
    opens: eventOf(events, 'template_collection_open'),
    signupStarts: eventOf(events, 'template_collection_signup_start'),
    signups: signups.filter((row) => COLLECTION_ID.test(row.key)).reduce((sum, row) => sum + row.visitors, 0),
    top,
  }
}

export async function titlesOf(admin: SupabaseClient, ids: string[]): Promise<Map<string, string | null>> {
  if (ids.length === 0) return new Map()
  const { data, error } = await admin.from('template_shares').select('id, title').in('id', ids).returns<{ id: string; title: string | null }[]>()
  if (error) return new Map()
  return new Map(data.map((row) => [row.id, row.title]))
}
