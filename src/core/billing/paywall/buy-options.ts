// What /pricing?buy=<product> opens (buy-link.ts makes such links). On its own, without the link
// building and the WeChat guide's hand-off, so the pricing page's first load carries only this.

import type { SiteProduct } from "../../config"
import type { PaywallOpenOptions } from "./use-paywall-state"

export const BUY_PARAM = "buy"

// What /pricing opens the paywall on for such a link; null for no (or an unknown) product.
export function buyOptions(search: string, products: readonly SiteProduct[]): PaywallOpenOptions | null {
  const id = new URLSearchParams(search).get(BUY_PARAM)
  const product = products.find((p) => p.id === id)
  if (!product) return null
  if (product.tier === "pack") return { step: "packs", packId: product.id }
  return { tier: product.tier, period: product.interval === "year" ? "year" : "month", planId: product.id }
}
