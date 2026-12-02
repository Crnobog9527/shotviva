import 'server-only'

import type { PerkFacts } from '@/core/billing/paywall'
import { isWishlistEnabled } from '@/core/wishlist'
import { site } from '@/site/site.config'

// What every PaywallProvider is told about the plans: the wishlist switch (its vote perk). The
// read is cached, so the paywall stays in the prerendered shell of every page that mounts it.
export async function paywallPerkFacts(): Promise<PerkFacts> {
  return { wishlistLive: await isWishlistEnabled(site) }
}
