"use client"

import { useLocale } from "next-intl"
import { useEffect, useRef } from "react"

import type { SiteProduct } from "../../config"
import type { Locale } from "../../i18n/locales"
import { buyOptions } from "./buy-link"
import { landHandoff } from "./handoff-landing"
import type { PaywallOpenOptions } from "./use-paywall-state"

// /pricing?buy=<product> (buy-link.ts) opens the paywall on that product, once. The address is read
// after hydration, so the page stays static; the parameter stays on, for the sign-in's way back.
// A WeChat sign-in hand-off on it goes to its sign-in first (handoff-landing.ts).
export function useBuyFromLink(products: readonly SiteProduct[], open: (options: PaywallOpenOptions) => void): void {
  const locale = useLocale() as Locale
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    if (landHandoff(locale)) return
    const options = buyOptions(window.location.search, products)
    if (options) open(options)
  }, [products, open, locale])
}
