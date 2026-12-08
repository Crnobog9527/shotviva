"use client"

import { useLocale } from "next-intl"
import { useEffect, useRef } from "react"

import type { SiteProduct } from "../../config"
import type { Locale } from "../../i18n/locales"
import { buyOptions } from "./buy-options"
import type { PaywallOpenOptions } from "./use-paywall-state"

// /pricing?buy=<product> (buy-options.ts) opens the paywall on that product, once. The address is read
// after hydration, so the page stays static; the parameter stays on, for the sign-in's way back.
// A WeChat sign-in hand-off on it (#h=…) goes to its sign-in first (handoff-landing.ts), loaded only
// for such an address so every other page's first load stays as it was.
export function useBuyFromLink(products: readonly SiteProduct[], open: (options: PaywallOpenOptions) => void): void {
  const locale = useLocale() as Locale
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    const openFromSearch = () => {
      const options = buyOptions(window.location.search, products)
      if (options) open(options)
    }
    if (!window.location.hash.startsWith("#h=")) {
      openFromSearch()
      return
    }
    void import("./handoff-landing").then(
      ({ landHandoff }) => {
        if (!landHandoff(locale)) openFromSearch()
      },
      openFromSearch,
    )
  }, [products, open, locale])
}
