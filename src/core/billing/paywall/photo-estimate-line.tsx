"use client"

import { useTranslations } from "next-intl"
import type { ReactNode } from "react"

import { IMAGE_COUNT_BASELINE_CREDITS, imageCount } from "../photo-estimate"
import { monthlyAllowance, type Period, type TierOffer } from "./offer"

// The plan's monthly credits as images at the fixed baseline (IMAGE_COUNT_BASELINE_CREDITS), never
// the cheapest template's price. Monthly credits on both periods: a yearly plan grants the same
// twelve months upfront.
export function usePhotoCount(offer: TierOffer, period?: Period): number | null {
  return imageCount(monthlyAllowance(offer, period))
}

const mono = (chunks: ReactNode) => <span className="font-mono">{chunks}</span>

// "About 22 photos a month", under the credits line.
export function PhotoEstimateLine({ offer, period }: { offer: TierOffer; period: Period }) {
  const t = useTranslations("paywall")
  const count = usePhotoCount(offer, period)
  if (count === null) return null
  return <p className="mt-1 text-caption text-foreground">{t.rich("photoEstimate", { count, n: mono })}</p>
}

// The one footnote the estimate carries (Owner 2026-11-10), below the plans: says the baseline.
export function PhotoEstimateNote({ className }: { className?: string }) {
  const t = useTranslations("paywall")
  return <p className={`text-caption leading-[1.4] text-muted-foreground ${className ?? ""}`}>{t("photoEstimateNote", { credits: IMAGE_COUNT_BASELINE_CREDITS })}</p>
}
