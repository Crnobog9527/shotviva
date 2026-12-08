"use client"

import { useLocale, useTranslations } from "next-intl"
import { useCallback, useState } from "react"

import type { PackProduct, SiteProduct } from "../../config"
import { buttonVariants } from "../../ui/button"
import { cn } from "../../ui/cn"
import { DiscountProvider, useProductQuote } from "./discount-context"
import { DiscountBanner, DiscountEntry } from "./discount-controls"
import { BillingToggle } from "./billing-toggle"
import { offerLabel, packLooks, packOffers, productFor, tierOffers, yearlySaving, type Period, type TierOffer } from "./offer"
import { PackCard } from "./pack-card"
import { usePaywall, type PaywallTrigger } from "./paywall-context"
import { PhotoEstimateNote } from "./photo-estimate-line"
import { PlanCompare } from "./plan-compare"
import { heldPeriod } from "../subscription/standing"
import { usePlanReader, useStanding } from "./standing-context"
import type { PlanStanding } from "./standing-pick"
import { TierCard } from "./tier-card"
import { useBuyFromLink } from "./use-buy-from-link"
import { useMoney } from "./use-money"
import type { PaywallOpenOptions } from "./use-paywall-state"
import { packNote } from "./pack-note"
import "./tiers.css"

const ghost = "w-full min-h-12 rounded-control"

// /pricing (DESIGN §4.5, comps-v3-b pricing.html): the paywall's cards laid out flat, three
// tiers side by side from md up, the packs in a row of three below; on phones they stack.
// Only Pro's "Choose Pro" is a solid primary; Starter and Max are ghost buttons (Max's in
// gold). Every button opens the same paywall with that plan or pack picked; for a member the
// lower and current plans are locked and higher ones say Upgrade (T66). Prices render on
// the server, Monthly first (DESIGN §4.5 「默认显示按月」), so they are in the static HTML
// (建站规格 R5). A signed-in member with a yearly plan sees Yearly once their standing streams in,
// so their own plan reads "Your plan"; a period the visitor picks always wins. Under the cards:
// the photo estimate's footnote and the full comparison (Owner 2026-11-10).
type PricingProps = { products: readonly SiteProduct[] }

export function PricingPlans(props: PricingProps) {
  return <DiscountProvider><Plans {...props} /></DiscountProvider>
}

function Plans({ products }: PricingProps) {
  const t = useTranslations("paywall")
  const paywall = usePaywall()
  const readPlan = usePlanReader()
  const held = heldPeriod(useStanding())
  const [picked, setPeriod] = useState<Period | null>(null)
  const period = picked ?? held ?? "month"
  const offers = tierOffers(products, period)
  useBuyFromLink(products, useCallback((options: PaywallOpenOptions) => paywall.open(pricingTrigger(), options), [paywall]))
  return (
    <section aria-label={t("plansLabel")}>
      <DiscountBanner />
      <BillingToggle period={period} onChange={setPeriod} saving={yearlySaving(offers)} className="mt-6 md:mt-8 md:w-[400px]" />
      <div className="mt-3 grid gap-2 md:mt-8 md:grid-cols-3 md:gap-4">
        {offers.map((offer) => {
          const product = productFor(offer, period)
          const member = readPlan(offer.tier, period, product.id)
          return (
            <div key={product.id} data-tier={offer.tier} className="tier-shell">
              <TierCard
                offer={offer}
                period={period}
                selected={false}
                lock={member.lock}
                footer={<TierButton offer={offer} period={period} member={member} onPick={() => paywall.open(pricingTrigger(), { tier: offer.tier, period, planId: product.id })} />}
              />
            </div>
          )
        })}
      </div>
      <PhotoEstimateNote className="mt-3 px-0.5" />
      <PlanCompare offers={offers} period={period} />
      <PackRow packs={packOffers(products)} onPick={(packId) => paywall.open(pricingTrigger(), { step: "packs", packId })} />
      <DiscountEntry />
    </section>
  )
}

// "Choose Pro", or for a member (T66) "Upgrade to Pro" on a higher plan and a button that cannot
// be pressed on their own ("Your plan") or a lower one ("Not available"; the card says why).
function TierButton({ offer, period, member, onPick }: { offer: TierOffer; period: Period; member: PlanStanding; onPick(): void }) {
  const t = useTranslations("paywall")
  const tier = offerLabel(productFor(offer, period), useLocale(), t(`tiers.${offer.tier}`))
  if (member.lock) {
    return (
      <button type="button" disabled className={buttonVariants({ variant: "glass", size: "touch", className: cn(ghost, "disabled:opacity-60") })}>
        {t(member.lock === "current" ? "yourPlan" : "notAvailable")}
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={onPick}
      className={
        offer.tier === "pro"
          ? buttonVariants({ variant: "cta", size: "touch", className: "min-h-12 rounded-control" })
          : buttonVariants({ variant: "glass", size: "touch", className: cn(ghost, "text-[var(--tier-ghost-ink)]") })
      }
    >
      {t(member.upgrade ? "upgradeTo" : "choose", { tier })}
    </button>
  )
}

// Read at click time, not while rendering: the page is static, and its prices must be in the
// prerendered HTML (建站规格 R5), which a search-params read would push to the client.
function pricingTrigger(): PaywallTrigger {
  return new URLSearchParams(window.location.search).get("from") === "graylum" ? "graylum" : "pricing_page"
}

function PackRow({ packs, onPick }: { packs: PackProduct[]; onPick(id: PackProduct["id"]): void }) {
  const t = useTranslations("paywall")
  const looks = packLooks(packs)
  return (
    <>
      <div className="mt-6 mb-2 flex flex-wrap items-baseline justify-between gap-x-3 px-0.5 md:mt-8">
        <h2 className="text-headline font-semibold">{t("packsTitle")}</h2>
        <span className="text-caption text-muted-foreground">{packNote(t, packs)}</span>
      </div>
      <div className="grid gap-2 md:grid-cols-3 md:gap-4">
        {packs.map((pack, i) => (
          <div key={pack.id} className="pack-shell">
            <PackCard
              pack={pack}
              look={looks[i] ?? { tone: "graphite", flag: null }}
              action={
                <BuyPack pack={pack} onPick={onPick} />
              }
            />
          </div>
        ))}
      </div>
    </>
  )
}

function BuyPack({ pack, onPick }: { pack: PackProduct; onPick(id: PackProduct["id"]): void }) {
  const t = useTranslations("paywall")
  const money = useMoney()
  const quote = useProductQuote(pack)
  return <button type="button" onClick={() => onPick(pack.id)}
    aria-label={t("buyPackLabel", { count: pack.credits, price: money(quote.priceUsd) })}
    className={buttonVariants({ variant: "glass", size: "touch", className: "w-full rounded-full" })}>{t("buy")}</button>
}
