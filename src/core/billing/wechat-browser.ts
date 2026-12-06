// WeChat's in-app browser identifies itself with `MicroMessenger` in the User-Agent (also the
// WeChat desktop and mini-program webviews). It cannot open Alipay's app redirect, so a buyer
// there who picks Alipay is stuck on Waffo's page. Pure, shared by the paywall (browser) and the
// checkout route (server: the `in_wechat` flag on checkout_start).
export function isWechatBrowser(userAgent: string | null | undefined): boolean {
  return /MicroMessenger/i.test(userAgent ?? '')
}
