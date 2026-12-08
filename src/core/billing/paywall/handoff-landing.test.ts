import { afterEach, describe, expect, it, vi } from "vitest"

import { landHandoff } from "./handoff-landing"

const SITE = "https://shotviva.com"
const TOKEN = `svh_${"9f".repeat(32)}`

// The pricing page in the phone's own browser, opened from a WeChat hand-off link.
function openAt(path: string, cookie = "") {
  const at = new URL(path, SITE)
  const replace = vi.fn()
  vi.stubGlobal("document", { cookie })
  vi.stubGlobal("window", {
    location: { get pathname() { return at.pathname }, get search() { return at.search }, get hash() { return at.hash }, replace },
    history: { state: null, replaceState: (_: unknown, __: string, to: string) => { const next = new URL(to, at); at.pathname = next.pathname; at.search = next.search; at.hash = next.hash } },
  })
  return { at, replace }
}

describe("landHandoff", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("takes the reference out of the address and goes to the hand-off sign-in, back to this same plan", () => {
    const { at, replace } = openAt(`/zh/pricing?buy=pro_monthly&ref=cafe-one#h=${TOKEN}`)
    expect(landHandoff("zh")).toBe(true)
    expect(at.hash).toBe("")
    expect(replace).toHaveBeenCalledWith(`/zh/login?next=${encodeURIComponent("/zh/pricing?buy=pro_monthly&ref=cafe-one")}#h=${TOKEN}`)
  })

  it("only cleans the address when this browser already has a session", () => {
    const { at, replace } = openAt(`/pricing?buy=pack_s#h=${TOKEN}`, "sb-abc-auth-token=x")
    expect(landHandoff("en")).toBe(false)
    expect(`${at.pathname}${at.search}${at.hash}`).toBe("/pricing?buy=pack_s")
    expect(replace).not.toHaveBeenCalled()
  })

  it("does nothing on a plain buy link", () => {
    const { at, replace } = openAt("/zh/pricing?buy=pack_s#plans")
    expect(landHandoff("zh")).toBe(false)
    expect(at.hash).toBe("#plans")
    expect(replace).not.toHaveBeenCalled()
  })
})
