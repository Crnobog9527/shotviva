import 'server-only'

import { cacheLife } from 'next/cache'

import { createAdminSupabase } from '../../auth/supabase-admin'
import { logger } from '../../logger'
import { readA7sBreakdown, readA7sEvents } from './a7s-load'
import { COLLECTION_FILTERS, collectionIds, loadCollectionLinks, shapeA7s, SIGNUP_FILTERS, titlesOf, TOP_COLLECTIONS, type A7sCollections, type CollectionStats } from './collections'
import { windowFor, type Range, type Window } from './range'

export type CollectionsBlock = { status: 'ok'; window: Window; data: CollectionStats } | { status: 'error' }

// The database half is cached like the page's other blocks (10 minutes per range); a failure
// throws inside the cache, so it is not kept. The A7s half uses a7s-load's own short cache, and
// its failure is part of the data: the link counts still show.
async function cachedLinks(range: Range) {
  'use cache'
  cacheLife({ stale: 300, revalidate: 600, expire: 900 })
  const window = windowFor(range, new Date())
  return { window, data: await loadCollectionLinks(createAdminSupabase(), window) }
}

async function readA7sCollections(range: Range): Promise<A7sCollections> {
  const [events, byCollection, signups] = await Promise.all([
    readA7sEvents(range),
    readA7sBreakdown(range, { dim: 'prop_key', propKey: 'collection_id', filters: COLLECTION_FILTERS, limit: TOP_COLLECTIONS }),
    readA7sBreakdown(range, { dim: 'prop_key', propKey: 'share_collection_id', filters: SIGNUP_FILTERS, limit: 1000 }),
  ])
  const reads = [events, byCollection, signups]
  if (reads.some((read) => read.status === 'unconfigured')) return { status: 'unconfigured' }
  if (events.status !== 'ok' || byCollection.status !== 'ok' || signups.status !== 'ok') return { status: 'failed' }
  const titles = await titlesOf(createAdminSupabase(), collectionIds(byCollection.data))
  return shapeA7s(events.data, byCollection.data, signups.data, titles)
}

export async function readCollections(range: Range): Promise<CollectionsBlock> {
  const a7s = readA7sCollections(range).catch((): A7sCollections => ({ status: 'failed' }))
  try {
    const links = await cachedLinks(range)
    return { status: 'ok', window: links.window, data: { ...links.data, a7s: await a7s } }
  } catch (error) {
    logger.error('admin.collections.read_failed', { error })
    return { status: 'error' }
  }
}
