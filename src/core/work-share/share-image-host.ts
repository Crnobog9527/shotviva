import 'server-only'

import { serverEnv } from '../env'
import { publicEnv } from '../public-env'

// Where a share page loads its images from (ARCHITECTURE §6.2「作品集分享」, speed plan E,
// 2026-12-10). Off (the default): the page points at /api/s/w/<share>/<job>/<side> on this site,
// which answers a 302 to the full file on R2's own host, as before. On: the image CDN's host
// (NEXT_PUBLIC_IMAGE_CDN_URL, img-eo) serving /api/s/w/<share>/<job>/<side>/w768.webp, the 768 px
// display copy, so a mainland visitor never needs *.r2.cloudflarestorage.com and fetches about a
// third of the bytes. Both must be set: SHARE_IMAGES_VIA_CDN=on is turned on only after EdgeOne
// has the rule for that path (a 60-second node copy, following the redirect), because its standing
// rule for /_next/image keeps a copy for a year, which would outlive a revoked link.
export function shareImageHost(): string | null {
  const cdn = publicEnv.NEXT_PUBLIC_IMAGE_CDN_URL
  return cdn && serverEnv().SHARE_IMAGES_VIA_CDN === 'on' ? cdn : null
}

// The revocation bound: EdgeOne's rule for /api/s/w/* keeps a display copy for this long and no
// longer (forced node TTL), so a revoked link's images stop within this many seconds of the
// revocation for any new fetch. Nothing else may add to it: R2 answers the signed GET with
// SHARE_IMAGE_CACHE, which forbids shared caches and makes browsers revalidate every time (the
// rule sets browser caching to 不缓存 too), and Vercel keeps nothing (the route is no-store).
export const SHARE_IMAGE_TTL_SECONDS = 60
export const SHARE_IMAGE_CACHE = 'private, max-age=0'
