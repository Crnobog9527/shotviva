import 'server-only'

import { cacheLife, cacheTag } from 'next/cache'

import { createAdminSupabase } from '../auth/supabase-admin'
import { FAILED_READ_LIFE } from '../cache-life'
import { AppError } from '../errors'
import { logger } from '../logger'
import { settle, unwrap, type Settled } from '../shared-read'
import { footerBadgeRowSchema, toFooterBadge, type FooterBadge, type FooterBadgeRow } from './schema'

// The admin page expires this tag on every save and delete (updateTag), so a change shows
// without a deploy; the lifetime only bounds an instance that missed the expiry.
export const FOOTER_BADGES_CACHE_TAG = 'footer-badges'
export const FOOTER_BADGES_LIFE = { revalidate: 3600, expire: 86_400 } as const

// The footer never carries more than this (需求单 #02: at most 10 badges).
export const FOOTER_BADGES_MAX = 12

const COLUMNS = 'id, link_url, rel, image_url, image_width, image_height, alt_text'

// Partial index footer_badges_enabled_order_idx (where is_enabled) serves this.
export async function loadFooterBadgeRows(db: ReturnType<typeof createAdminSupabase>): Promise<FooterBadgeRow[]> {
  const { data, error } = await db
    .from('footer_badges')
    .select(COLUMNS)
    .eq('is_enabled', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(FOOTER_BADGES_MAX)
  if (error) throw new AppError('INTERNAL', 'footer_badges read failed', { cause: new Error(error.message) })
  return footerBadgeRowSchema.array().parse(data)
}

// One copy for the region and both languages; a failed read is kept a minute only.
async function sharedRows(): Promise<Settled<FooterBadgeRow[]>> {
  'use cache: remote'
  cacheTag(FOOTER_BADGES_CACHE_TAG)
  const result = await settle(() => loadFooterBadgeRows(createAdminSupabase()))
  cacheLife(result.ok ? FOOTER_BADGES_LIFE : FAILED_READ_LIFE)
  return result
}

type Load = () => Promise<FooterBadgeRow[]>
const loadLive: Load = async () => unwrap(await sharedRows())

// The cached body, apart for tests. A failed read shows no badges rather than breaking the page.
export async function badgesOrEmpty(load: Load = loadLive): Promise<FooterBadge[]> {
  try {
    const badges = (await load()).map(toFooterBadge).filter((badge): badge is FooterBadge => badge !== null)
    cacheLife(FOOTER_BADGES_LIFE)
    return badges
  } catch (error) {
    cacheLife(FAILED_READ_LIFE)
    logger.error('footer_badges.read_failed', { error })
    return []
  }
}

export async function footerBadges(): Promise<FooterBadge[]> {
  'use cache'
  cacheTag(FOOTER_BADGES_CACHE_TAG)
  return badgesOrEmpty()
}
