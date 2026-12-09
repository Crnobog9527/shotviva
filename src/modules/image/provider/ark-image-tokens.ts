import type { ProviderInput } from '@/core/jobs'
import { ARK_RESOLUTIONS } from '@/core/providers/ark'

import { arkSize } from './ark-image-provider'

// Output tokens Ark bills for one image of this tier and ratio: width × height / 256. 'original'
// counts as square (same area). Used by the daily reconciliation, which compares in tokens.
export function arkImageTokens(resolution: string, aspectRatio: string): number {
  const tier = (ARK_RESOLUTIONS as readonly string[]).includes(resolution) ? resolution as ProviderInput['resolution'] : '2k'
  const size = arkSize({ resolution: tier, aspectRatio, photoCount: 0, images: [] })
  return (size.width * size.height) / 256
}
