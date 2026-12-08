"use client"

import { useEffect, useRef } from "react"

import type { SiteProduct } from "../../config"
import { buyOptions } from "./buy-link"
import type { PaywallOpenOptions } from "./use-paywall-state"

// /pricing?buy=<product> (buy-link.ts) opens the paywall on that product, once. The address is read
// after hydration, so the page stays static; the parameter stays on, for the sign-in's way back.
export function useBuyFromLink(products: readonly SiteProduct[], open: (options: PaywallOpenOptions) => void): void {
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    const options = buyOptions(window.location.search, products)
    if (options) open(options)
  }, [products, open])
}
