// The link a buyer takes from WeChat's browser to their own (wallet payments cannot finish inside
// WeChat): /pricing with the product picked, in the page's language. /pricing is public, so it
// opens before any sign-in, and the sign-in on the way to checkout comes back to the same address.

import type { SiteProduct } from "../../config"
import type { Locale } from "../../i18n/locales"
import { localizePath } from "../../i18n/paths"
import type { PaywallOpenOptions } from "./use-paywall-state"

export const BUY_PARAM = "buy"

// What the next browser would otherwise lose: a Graylum top-up's way back, and a partner's `ref`
// (its cookie stays behind in WeChat; the new browser sets its own from the address).
const KEPT = ["from", "return_to", "ref"]

export function buyLink(href: string, productId: SiteProduct["id"], locale: Locale, ref?: string | null): string {
  const here = new URL(href)
  const url = new URL(localizePath("/pricing", locale), here.origin)
  url.searchParams.set(BUY_PARAM, productId)
  for (const key of KEPT) {
    const value = here.searchParams.get(key)
    if (value) url.searchParams.set(key, value)
  }
  if (ref) url.searchParams.set("ref", ref)
  return url.toString()
}

// What /pricing opens the paywall on for such a link; null for no (or an unknown) product.
export function buyOptions(search: string, products: readonly SiteProduct[]): PaywallOpenOptions | null {
  const id = new URLSearchParams(search).get(BUY_PARAM)
  const product = products.find((p) => p.id === id)
  if (!product) return null
  if (product.tier === "pack") return { step: "packs", packId: product.id }
  return { tier: product.tier, period: product.interval === "year" ? "year" : "month", planId: product.id }
}

const address = () => `${window.location.pathname}${window.location.search}`

// Bounded: the copy button waits for this answer.
const REF_WAIT_MS = 3000

async function readRef(): Promise<string | null> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), REF_WAIT_MS)
  try {
    const response = await fetch("/api/referral", { cache: "no-store", signal: stop.signal })
    const body = response.ok ? ((await response.json()) as { ref?: unknown }) : null
    return typeof body?.ref === "string" ? body.ref : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// While the guide is on screen the address bar holds the buy link, so WeChat's own 「在浏览器打开」
// takes the same one the copy button does. `onRef` gets the partner's slug (or null) once it is
// known, and the copy button waits for it: a link copied earlier would leave the partner behind.
// Returns the undo; neither step touches an address the buyer has since navigated away to.
export function holdBuyLink(
  productId: SiteProduct["id"], locale: Locale, onRef: (ref: string | null) => void, read: () => Promise<string | null> = readRef,
): () => void {
  const original = `${address()}${window.location.hash}`
  let shown = ""
  let live = true
  const show = (slug: string | null) => {
    const url = new URL(buyLink(window.location.href, productId, locale, slug))
    shown = `${url.pathname}${url.search}`
    window.history.replaceState(null, "", shown)
  }
  show(null)
  void read().then((slug) => {
    if (!live) return
    if (slug && address() === shown) show(slug)
    onRef(slug)
  })
  return () => {
    live = false
    if (address() === shown) window.history.replaceState(null, "", original)
  }
}
