// The link a buyer takes from WeChat's browser to their own (wallet payments cannot finish inside
// WeChat): /pricing with the product picked, in the page's language. /pricing is public, so it
// opens before any sign-in, and the sign-in on the way to checkout comes back to the same address.

import { isHandoffToken, withHandoff } from "../../auth/handoff/link"
import { hasSessionCookie } from "../../auth/session-hint"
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

// The address with its fragment: the hand-off reference rides there (core/auth/handoff/link.ts).
const address = () => `${window.location.pathname}${window.location.search}${window.location.hash}`

// Bounded: the copy button waits for these answers.
const WAIT_MS = 3000

async function askJson(url: string, init: RequestInit): Promise<Record<string, unknown> | null> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), WAIT_MS)
  try {
    const response = await fetch(url, { ...init, cache: "no-store", signal: stop.signal })
    return response.ok ? ((await response.json()) as Record<string, unknown>) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function readRef(): Promise<string | null> {
  const body = await askJson("/api/referral", {})
  return typeof body?.ref === "string" ? body.ref : null
}

// A signed-in buyer's one-time sign-in hand-off (ARCHITECTURE §7「微信交接登录」), so the other
// browser does not start from a fresh SMS sign-in; null for a visitor without a session (no call),
// an account that cannot hand off, or any failure (the plain link still works).
async function mintHandoff(): Promise<string | null> {
  if (!hasSessionCookie(document.cookie)) return null
  const body = await askJson("/api/auth/handoff", { method: "POST" })
  return isHandoffToken(body?.token) ? body.token : null
}

export type HeldLink = { ref: string | null; handoff: string | null }
type Readers = { ref: () => Promise<string | null>; handoff: () => Promise<string | null> }

// The link as copied and as put in the address bar: the buy link, plus the hand-off as its fragment.
export function heldLink(href: string, productId: SiteProduct["id"], locale: Locale, held: HeldLink): string {
  return withHandoff(buyLink(href, productId, locale, held.ref), held.handoff)
}

// While the guide is on screen the address bar holds the buy link, so WeChat's own 「在浏览器打开」
// takes the same one the copy button does. `onReady` gets the partner's slug and the hand-off (each
// null when there is none) once both are known, and the copy button waits for them: a link copied
// earlier would leave the partner, or the hand-off, behind. Returns the undo; neither step touches
// an address the buyer has since navigated away to. The undo also takes the hand-off back out of
// the address bar.
export function holdBuyLink(
  productId: SiteProduct["id"], locale: Locale, onReady: (held: HeldLink) => void,
  read: Readers = { ref: readRef, handoff: mintHandoff },
): () => void {
  const original = address()
  let shown = ""
  let live = true
  const show = (held: HeldLink) => {
    const url = new URL(heldLink(window.location.href, productId, locale, held))
    shown = `${url.pathname}${url.search}${url.hash}`
    window.history.replaceState(null, "", shown)
  }
  show({ ref: null, handoff: null })
  void Promise.all([read.ref(), read.handoff()]).then(([ref, handoff]) => {
    if (!live) return
    const held = { ref, handoff }
    if ((ref || handoff) && address() === shown) show(held)
    onReady(held)
  })
  return () => {
    live = false
    if (address() === shown) window.history.replaceState(null, "", original)
  }
}
