// Whether a checkout was opened inside WeChat's in-app browser, kept on the provider session's
// metadata (in_wechat) and so on the saved checkout attempt: 「发起支付未完成」 shows it, since Alipay
// and card pages often stop there. Only this flag is kept, never the user agent itself.
const WECHAT_UA = /\bMicroMessenger\//i

export const IN_WECHAT_META = 'in_wechat'

export function inWechatBrowser(userAgent: string | null | undefined): boolean {
  return typeof userAgent === 'string' && WECHAT_UA.test(userAgent)
}

export function wechatMetadata(inWechat: boolean | undefined): Record<string, string> {
  return inWechat ? { [IN_WECHAT_META]: 'true' } : {}
}
