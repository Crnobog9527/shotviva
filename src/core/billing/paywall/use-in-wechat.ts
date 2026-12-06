"use client"

import { useSyncExternalStore } from "react"

import { isWechatBrowser } from "../wechat-browser"

const never = () => () => {}

// True inside WeChat's in-app browser, read from the browser's own User-Agent. The server render
// and the first client render say false (same markup), then it settles once hydrated.
export function useInWechat(): boolean {
  return useSyncExternalStore(never, () => isWechatBrowser(navigator.userAgent), () => false)
}
