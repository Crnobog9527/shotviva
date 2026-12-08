import { afterEach, describe, expect, it, vi } from "vitest"

import { TEST_PRODUCTS } from "../stripe/test-products"
import { buyLink, buyOptions, holdBuyLink } from "./buy-link"

const SITE = "https://shotviva.com"

describe("buyLink", () => {
  it("is /pricing in the page's language with the product, from any page", () => {
    expect(buyLink(`${SITE}/zh/generate?x=1#top`, "pro_monthly", "zh")).toBe(`${SITE}/zh/pricing?buy=pro_monthly`)
    expect(buyLink(`${SITE}/account`, "pack_m", "en")).toBe(`${SITE}/pricing?buy=pack_m`)
  })

  it("keeps a Graylum top-up's way back and the partner's ref", () => {
    const link = new URL(buyLink(`${SITE}/pricing?from=graylum&return_to=https%3A%2F%2Fx.test%2Fb&ref=cafe-one&session=s`, "pack_s", "en"))
    expect(Object.fromEntries(link.searchParams)).toEqual({ buy: "pack_s", from: "graylum", return_to: "https://x.test/b", ref: "cafe-one" })
    // The cookie's partner (first click) wins over what the address says.
    expect(buyLink(`${SITE}/pricing?ref=later`, "pack_s", "en", "first")).toBe(`${SITE}/pricing?buy=pack_s&ref=first`)
  })

  it("is never a provider's address", () => {
    expect(new URL(buyLink(`${SITE}/pricing`, "pack_s", "en")).origin).toBe(SITE)
  })
})

describe("buyOptions", () => {
  it("opens a plan at its own period, and a pack", () => {
    expect(buyOptions("?buy=pro_monthly", TEST_PRODUCTS)).toEqual({ tier: "pro", period: "month", planId: "pro_monthly" })
    expect(buyOptions("?buy=max_yearly", TEST_PRODUCTS)).toEqual({ tier: "max", period: "year", planId: "max_yearly" })
    expect(buyOptions("?buy=pack_m", TEST_PRODUCTS)).toEqual({ step: "packs", packId: "pack_m" })
  })

  it("is nothing without a product the page sells", () => {
    expect(buyOptions("", TEST_PRODUCTS)).toBeNull()
    expect(buyOptions("?buy=gold_forever", TEST_PRODUCTS)).toBeNull()
  })
})

// The address bar as the browser keeps it, enough for holdBuyLink.
function browserAt(path: string) {
  const at = new URL(path, SITE)
  const location = {
    get href() { return at.href },
    get pathname() { return at.pathname },
    get search() { return at.search },
    get hash() { return at.hash },
  }
  const go = (to: string) => { const next = new URL(to, at); at.pathname = next.pathname; at.search = next.search; at.hash = next.hash }
  vi.stubGlobal("window", { location, history: { replaceState: (_: unknown, __: string, to: string) => go(to) } })
  return { location, go }
}

describe("holdBuyLink", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("puts the buy link in the address bar, adds the partner once known, and puts the address back", async () => {
    const { location } = browserAt("/zh/generate?t=1")
    const known = vi.fn()
    const undo = holdBuyLink("pro_monthly", "zh", known, async () => "cafe-one")
    expect(location.href).toBe(`${SITE}/zh/pricing?buy=pro_monthly`)
    // Not known yet: the copy button is still waiting.
    expect(known).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(location.href).toBe(`${SITE}/zh/pricing?buy=pro_monthly&ref=cafe-one`)
    expect(known).toHaveBeenCalledWith("cafe-one")
    undo()
    expect(location.href).toBe(`${SITE}/zh/generate?t=1`)
  })

  it("says there is no partner too, and nothing once the guide is gone", async () => {
    browserAt("/pricing")
    const known = vi.fn()
    holdBuyLink("pack_s", "en", known, async () => null)
    await Promise.resolve()
    expect(known).toHaveBeenCalledWith(null)
    const late = vi.fn()
    holdBuyLink("pack_s", "en", late, async () => "cafe-one")()
    await Promise.resolve()
    expect(late).not.toHaveBeenCalled()
  })

  it("leaves a page the buyer has moved on to alone", async () => {
    const { location, go } = browserAt("/pricing")
    const undo = holdBuyLink("pack_s", "en", vi.fn(), async () => "cafe-one")
    go("/account")
    await Promise.resolve()
    undo()
    expect(location.href).toBe(`${SITE}/account`)
  })
})
