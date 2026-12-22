// WeChat Pay's cap on Waffo (docs.waffo.ai payments/methods, read 2026-12-22; CN¥1,000 until then):
// per order, checked in the order's pricing currency: $420 for a USD order (ours all are), ¥3,000
// for a CNY one. Above it Waffo hides WeChat Pay and the buyer pays another way. Waffo names no
// monthly cap any more. Pure, shared by the paywall and checkout.
export const WECHAT_LIMIT_CENTS = 42_000

// Tax, when Waffo adds any, comes on top of our price: an order it lifts over the cap simply loses
// WeChat Pay on Waffo's page, where Alipay is still offered.
export const overWechatLimit = (cents: number): boolean => cents > WECHAT_LIMIT_CENTS
