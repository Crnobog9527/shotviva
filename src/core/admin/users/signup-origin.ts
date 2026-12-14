import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { logger } from '@/core/logger'

import type { SignupOrigin } from './detail-types'
import { backlinkHostOf, matchBacklink, sourceKeyOf, type Backlink } from './signup-source'

// Where the account signed up from (Owner 2026-12-14), for the user detail's 「注册来源」 block:
// the place Vercel derived from the sign-up IP (account_signup_geo, 2073) and the browser's first
// touch (account_first_touch, 1546), both by primary key, plus the footer-badge directories
// (footer_badges, 1850, a handful of rows) to name a backlink, and whether a ?ref= slug is a
// promoter's (affiliates.slug). A failed read answers 'failed'
// so the rest of the dialog still shows.

const geoRow = z.object({ country: z.string().nullable(), region: z.string().nullable(), city: z.string().nullable() })
const touchRow = z.object({
  landing_path: z.string(),
  referrer_host: z.string().nullable(),
  utm_source: z.string().nullable(),
  utm_medium: z.string().nullable(),
  utm_campaign: z.string().nullable(),
  utm_term: z.string().nullable(),
  utm_content: z.string().nullable(),
  share_template_id: z.string().nullable(),
  graylum: z.boolean(),
  affiliate_slug: z.string().nullable(),
  landed_at: z.string(),
})
const badgeRow = z.object({ name: z.string(), link_url: z.string() })

async function backlinks(db: SupabaseClient): Promise<Backlink[]> {
  const { data, error } = await db.from('footer_badges').select('name, link_url')
  if (error) throw new Error(error.message)
  return badgeRow.array().parse(data).flatMap((row) => {
    const host = backlinkHostOf(row.link_url)
    return host ? [{ name: row.name, host }] : []
  })
}

// Whether the landing's ?ref= slug belongs to a promoter (affiliates.slug is unique).
async function isPromoter(db: SupabaseClient, slug: string | null): Promise<boolean> {
  if (!slug) return false
  const { data, error } = await db.from('affiliates').select('user_id').eq('slug', slug).maybeSingle()
  if (error) throw new Error(error.message)
  return data !== null
}

export async function userSignupOrigin(db: SupabaseClient, userId: string): Promise<SignupOrigin | 'failed'> {
  try {
    const [geo, touch, links] = await Promise.all([
      db.from('account_signup_geo').select('country, region, city').eq('user_id', userId).maybeSingle(),
      db.from('account_first_touch')
        .select('landing_path, referrer_host, utm_source, utm_medium, utm_campaign, utm_term, utm_content, share_template_id, graylum, affiliate_slug, landed_at')
        .eq('user_id', userId)
        .maybeSingle(),
      backlinks(db),
    ])
    if (geo.error) throw new Error(geo.error.message)
    if (touch.error) throw new Error(touch.error.message)
    const row = touch.data ? touchRow.parse(touch.data) : null
    const promoter = await isPromoter(db, row?.affiliate_slug ?? null)
    return {
      geo: geo.data ? geoRow.parse(geo.data) : null,
      touch: row && {
        key: sourceKeyOf({ landingPath: row.landing_path, referrerHost: row.referrer_host, utmSource: row.utm_source, utmMedium: row.utm_medium, promoter }),
        landingPath: row.landing_path,
        referrerHost: row.referrer_host,
        backlink: matchBacklink(row.referrer_host, links),
        utm: { source: row.utm_source, medium: row.utm_medium, campaign: row.utm_campaign, term: row.utm_term, content: row.utm_content },
        affiliateSlug: promoter ? row.affiliate_slug : null,
        shareTemplateId: row.share_template_id,
        graylum: row.graylum,
        landedAt: row.landed_at,
      },
    }
  } catch (error) {
    logger.warn('admin.user_detail.signup_origin_failed', { error })
    return 'failed'
  }
}
