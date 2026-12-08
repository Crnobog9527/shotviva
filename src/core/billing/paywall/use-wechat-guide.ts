"use client"

import { useLocale } from "next-intl"
import { useEffect, useState } from "react"

import { trackWechatGuideView } from "../../analytics/browser/client"
import type { SiteProduct } from "../../config"
import type { Locale } from "../../i18n/locales"
import { copyText } from "../../ui/copy-to-clipboard"
import { heldLink, holdBuyLink, type HeldLink } from "./buy-link"

// The copy button's outcome; `link` is shown for a long press when copying failed.
export type CopiedLink = { ok: boolean; link: string }

// State behind the "open in your browser" guide (wechat-browser-guide.tsx). `active`: the guide is
// on screen. `ready`: the partner's slug and the sign-in hand-off are known, so the link can be
// copied. `personal`: the link carries a hand-off, so the guide says it is the buyer's own for 10
// minutes. The copy itself stays inside the tap (no waiting there): WebKit only lets a tap write
// the clipboard.
export function useWechatGuide(active: boolean, productId: SiteProduct["id"]) {
  const locale = useLocale() as Locale
  const [copied, setCopied] = useState<CopiedLink | null>(null)
  const [held, setHeld] = useState<HeldLink | null>(null)
  useEffect(() => {
    if (!active) return
    trackWechatGuideView(productId)
    const undo = holdBuyLink(productId, locale, setHeld)
    return () => {
      setHeld(null)
      undo()
    }
  }, [active, productId, locale])
  const copy = async (host: HTMLElement) => {
    if (!held) return
    const link = heldLink(window.location.href, productId, locale, held)
    setCopied({ ok: await copyText(link, host), link })
  }
  return { ready: held !== null, personal: held?.handoff != null, copied, copy, reset: () => setCopied(null) }
}
