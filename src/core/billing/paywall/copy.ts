import type { PendingDiscount } from "../../codes"
import type { PaymentChannel } from "../../config"
import type { CheckoutMethod } from "../stripe/catalog"
import { overWechatLimit } from "../wechat-limit"
import type { Period } from "./offer"

// Which paywall message each payment line uses (DESIGN §4.5, ARCHITECTURE §6.3). On both
// channels a card plan renews and can be cancelled anytime, the wallet line buys one period that
// does not renew, and packs are one-time (Waffo card subscriptions since T50). On both channels the
// card line takes Apple Pay and Google Pay, for plans and packs (Waffo subscriptions too, 2026-11-25).
// The channel changes two labels: Waffo's card line reads 银行卡 on zh pages where Stripe's reads
// 海外银行卡 (Stripe adds 中国银行卡 beside it), and the wallet line names WeChat Pay beside Alipay when the channel's checkout offers it
// (`wechatPay`: STRIPE_WECHAT_PAY on Stripe, T73; WAFFO_WECHAT_PAY on Waffo); off, it reads Alipay. 中国银行卡
// (zh pages on Stripe, T64) reads like a card: plans renew, packs are one-time. On zh pages the
// Managed Payments card is worded 海外银行卡 by the zh catalog itself. Pure, so every line is
// unit-tested.

export type PaywallMessage = { key: string; values?: Record<string, string> }

export function methodLabel(channel: PaymentChannel, method: CheckoutMethod, wechatPay = false): PaywallMessage {
  if (method === "card") return { key: channel === "waffo" ? "cardWallets" : "card" }
  if (method === "cn_card") return { key: "cnCard" }
  return { key: wechatPay ? "wallet" : "alipay" }
}

// Waffo's WeChat Pay takes at most CN¥1,000 a payment and a month (wechat-limit.ts); Alipay has no
// cap. Shown before the buyer leaves for Waffo, only while Waffo offers WeChat Pay; a price over
// the cap gets the stronger line. Stripe's WeChat Pay has no such cap in this copy.
export function wechatCapNote(channel: PaymentChannel, wechatPay: boolean, cents: number | null): (PaywallMessage & { over: boolean }) | null {
  if (channel !== "waffo" || !wechatPay) return null
  const over = cents !== null && overWechatLimit(cents)
  return { key: over ? "wechatCapOver" : "wechatCap", over }
}

// The order the method picker lists the page's methods in, and the one it opens on. zh pages lead
// with the wallet line (支付宝 / 微信支付) and open on it (Owner 2026-12-08): mainland buyers who
// tapped through the picker paid with the card listed first, which often failed. English pages keep
// the catalog's order and open with nothing picked. The set itself stays catalog offeredMethods,
// which checkout enforces; only the order and the starting pick change.
export function listedMethods(methods: readonly CheckoutMethod[], locale: string): CheckoutMethod[] {
  if (!locale.startsWith("zh")) return [...methods]
  return [...methods.filter((m) => m === "alipay"), ...methods.filter((m) => m !== "alipay")]
}

export function preselectedMethod(methods: readonly CheckoutMethod[], locale: string): CheckoutMethod | null {
  return locale.startsWith("zh") && methods.includes("alipay") ? "alipay" : null
}

// Inside WeChat's in-app browser no payment starts, whatever the method: Alipay's redirect is
// blocked there, Waffo's cashier asks for another browser for WeChat Pay and cards alike (behind a
// modal that cannot be closed), Stripe's WeChat Pay is a QR code the same phone cannot scan, and
// nothing shows that Stripe's card page works in that webview. So any picked method shows the way
// to the phone's browser.
export function needsExternalBrowser(inWechat: boolean, method: CheckoutMethod | null): boolean {
  return inWechat && method !== null
}

// What the guide says needs the browser: the card, or the wallets (WeChat Pay named only where the
// channel takes it for this price).
export function guideSubject(channel: PaymentChannel, method: CheckoutMethod, wechatPay: boolean, cents: number | null): "card" | "both" | "alipay" {
  if (method !== "alipay") return "card"
  return !wechatPay || wechatCapNote(channel, wechatPay, cents)?.over ? "alipay" : "both"
}

export function methodNote(
  _channel: PaymentChannel,
  input: { kind: "plan" | "pack"; method: CheckoutMethod; period: Period },
): PaywallMessage {
  if (input.kind === "pack") return { key: "oneTime" }
  return input.method === "alipay" ? { key: "walletOnce", values: { period: input.period } } : { key: "cardRenews" }
}

export function planFinePrint(
  _channel: PaymentChannel,
  input: { method: CheckoutMethod; period: Period; price: string },
): PaywallMessage {
  return input.method === "alipay"
    ? { key: "finePlanWallet", values: { period: input.period } }
    : { key: "finePlanCard", values: { period: input.period, price: input.price } }
}

// Stripe repeating windows run from the first payment in calendar months. A yearly invoice
// is discounted in full if its billing date falls inside the window.
export function discountTerm(
  offer: Pick<PendingDiscount, "duration" | "months">, singlePayment: boolean, period: Period,
): { key: string; values?: Record<string, number> } {
  if (singlePayment) return { key: "codeOnce" }
  if (offer.duration === "once") return { key: period === "year" ? "codeFirstYear" : "codeFirstMonth" }
  if (offer.duration === "forever") return { key: "codeEvery" }
  const months = offer.months ?? 0
  if (period === "year") return { key: "codeAnnualPayments", values: { count: Math.ceil(months / 12) } }
  return { key: "codeMonths", values: { months } }
}
