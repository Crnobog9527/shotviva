// WeChat's in-app browser identifies itself with `MicroMessenger` in the User-Agent (also the
// WeChat desktop and mini-program webviews). A payment cannot be finished there, so the paywall
// sends the buyer to the phone's browser whichever method they pick (paywall/copy). Pure, shared by
// the paywall (browser) and the checkout route (server: the `in_wechat` flag on checkout_start,
// now only from a page loaded before that guide).
export function isWechatBrowser(userAgent: string | null | undefined): boolean {
  return /MicroMessenger/i.test(userAgent ?? '')
}

// The same flag kept on the provider session's metadata (in_wechat) and so on the saved checkout
// attempt: 「发起支付未完成」 shows it. Only this flag is kept, never the user agent itself.
export const IN_WECHAT_META = 'in_wechat'

export function wechatMetadata(inWechat: boolean | undefined): Record<string, string> {
  return inWechat ? { [IN_WECHAT_META]: 'true' } : {}
}
