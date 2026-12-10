import 'server-only'

import { serverEnv } from '../env'
import { publicEnv } from '../public-env'

// Where a share page loads its images from (ARCHITECTURE §6.2「作品集分享」, speed plan E,
// 2026-12-10). Off (the default): the page points at /api/s/w/<share>/<job>/<side> on this site,
// which answers a 302 to the full file on R2's own host, as before. On: the image CDN's host
// (NEXT_PUBLIC_IMAGE_CDN_URL, img-eo) serving /api/s/w/<share>/<job>/<side>/w768.webp, the 768 px
// display copy, so a mainland visitor never needs *.r2.cloudflarestorage.com and fetches about a
// third of the bytes. Both must be set: SHARE_IMAGES_VIA_CDN=on is turned on only after EdgeOne
// has the rule for that path (a 60-second copy, following the redirect), because its standing
// rule for /_next/image keeps a copy for a year, which would outlive a revoked link.
export function shareImageHost(): string | null {
  const cdn = publicEnv.NEXT_PUBLIC_IMAGE_CDN_URL
  return cdn && serverEnv().SHARE_IMAGES_VIA_CDN === 'on' ? cdn : null
}

// How long anyone may keep a display copy: the CDN rule keeps it 60 seconds and this tells
// browsers the same, so a revoked link's images stop within a minute of the revocation.
export const SHARE_IMAGE_TTL_SECONDS = 60
export const SHARE_IMAGE_CACHE = `public, max-age=${SHARE_IMAGE_TTL_SECONDS}`
