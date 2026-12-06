import { describe, expect, it } from "vitest"

import { wechatAlipayNotice } from "./copy"

describe("wechatAlipayNotice (Alipay inside WeChat)", () => {
  it("Waffo with WeChat Pay on and a price under the cap: point at WeChat Pay and offer the switch", () => {
    expect(wechatAlipayNotice("waffo", true, 4990)).toEqual({ key: "wechatAlipayBlocked", canSwitch: true })
    expect(wechatAlipayNotice("waffo", true, null)).toEqual({ key: "wechatAlipayBlocked", canSwitch: true })
  })

  it("Waffo over the ¥1,000 cap, or WeChat Pay off: no switch, point at a card", () => {
    expect(wechatAlipayNotice("waffo", true, 29_900)).toEqual({ key: "wechatAlipayBlockedCard", canSwitch: false })
    expect(wechatAlipayNotice("waffo", false, 4990)).toEqual({ key: "wechatAlipayBlockedCard", canSwitch: false })
  })

  it("Stripe lists both wallets on its own page: point at WeChat Pay, no switch", () => {
    expect(wechatAlipayNotice("stripe", true, 4990)).toEqual({ key: "wechatAlipayBlocked", canSwitch: false })
    expect(wechatAlipayNotice("stripe", false, 4990)).toEqual({ key: "wechatAlipayBlockedCard", canSwitch: false })
  })
})
