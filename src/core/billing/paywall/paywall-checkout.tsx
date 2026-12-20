"use client"

import { useLocale, useTranslations } from "next-intl"
import { useRef, useState, type MouseEvent } from "react"

import { ResponsiveSheet } from "../../ui/responsive-sheet"
import { refocus } from "../../ui/use-focus-back-on-close"
import { offeredMethods, type CheckoutMethod } from "../stripe/catalog"
import { CheckoutBar } from "./checkout-bar"
import { usePaymentChannel } from "./channel-context"
import { discountTerm, needsExternalBrowser, planFinePrint, preselectedMethod } from "./copy"
import { useDiscount, useProductQuote } from "./discount-context"
import { offerLabel, type Period } from "./offer"
import { PayMethods } from "./pay-methods"
import { checkoutTone, type ResolvedPick } from "./pick"
import { useStanding } from "./standing-context"
import { planStanding } from "./standing-pick"
import { useCheckout } from "./use-checkout"
import { useInWechat } from "./use-in-wechat"
import { useMoney } from "./use-money"
import { useWechatGuide, type CopiedLink } from "./use-wechat-guide"

type Purchase = {
  resolved: ResolvedPick
  period: Period
  quote: ReturnType<typeof useProductQuote>
  label: string
  note: string | null
  locked: string | null
}

export function PaywallCheckout({ resolved, period }: { resolved: ResolvedPick; period: Period }) {
  const t = useTranslations("paywall")
  const locale = useLocale()
  const standing = useStanding()
  const quote = useProductQuote(resolved.product)
  const money = useMoney()
  const price = money(quote.priceUsd)
  const plan = resolved.kind === "plan" ? resolved : null
  const member = plan ? planStanding(standing, plan.offer.tier, period, plan.product.id) : { upgrade: false, lock: null }
  const note = checkoutNote(t, standing, member.upgrade)
  const label = plan
    ? t(member.upgrade ? "ctaUpgrade" : "ctaPlan", { tier: offerLabel(plan.product, locale, t(`tiers.${plan.offer.tier}`)), price, period })
    : t("ctaPack", { count: resolved.product.credits, price })
  const locked = standing.orgMember ? t("orgMemberCheckout") : member.lock === "current" ? t("lockCurrentNote") : member.lock ? t("lockLower") : null
  return <PaymentMethodCheckout purchase={{ resolved, period, quote, label, note, locked }} />
}

// The upgrade note, and where the credits land: an active org's main admin buys into the org
// pool (Owner 2026-11-27, migration 2033).
function checkoutNote(t: ReturnType<typeof useTranslations<"paywall">>, standing: ReturnType<typeof useStanding>, upgrade: boolean): string | null {
  const upgradeNote = upgrade ? t(standing.subscription ? "upgradeNoteCancels" : "upgradeNote") : null
  return [upgradeNote, standing.orgPool ? t("orgPoolNote") : null].filter(Boolean).join(" ") || null
}

function PaymentMethodCheckout({ purchase }: { purchase: Purchase }) {
  // zh pages open on the wallet line, English ones on nothing (copy.ts preselectedMethod).
  const locale = useLocale()
  const startMethod = preselectedMethod(offeredMethods(usePaymentChannel(), locale), locale)
  const t = useTranslations("paywall")
  const [open, setOpen] = useState(false)
  const [method, setMethod] = useState<CheckoutMethod | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const { bar, clearStatus, copiedLink, personalLink } = usePurchaseCheckout(purchase, method, open)
  const pending = bar.status === "pending"
  const selectMethod = (next: CheckoutMethod | null) => {
    clearStatus()
    setMethod(next)
  }
  return (
    <>
      <CheckoutBar
        label={t("nextToPayment")}
        fine={purchase.label}
        note={purchase.note}
        tone={bar.tone}
        status="idle"
        locked={purchase.locked}
        onClick={(event) => {
          opener.current = event.currentTarget
          selectMethod(startMethod)
          setOpen(true)
        }}
      />
      <ResponsiveSheet
        nested
        open={open}
        onOpenChange={setOpen}
        locked={pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (opener.current) refocus(opener.current)
        }}
        title={t("choosePaymentMethod")}
        description={purchase.label}
        footer={
          <CheckoutBar
            compact
            {...bar}
          />
        }
      >
        <PayMethods method={method} onChange={selectMethod} kind={purchase.resolved.kind} period={purchase.period} cents={purchase.quote.cents} disabled={pending} failedLink={copiedLink && !copiedLink.ok ? copiedLink.link : null} personalLink={personalLink} />
      </ResponsiveSheet>
    </>
  )
}

// Keep the checkout attempt in the paywall when its method picker closes, so retrying
// the same purchase after an unclear response reuses the existing idempotency key.
// Inside WeChat no method starts a checkout: the primary copies the buy link instead.
function usePurchaseCheckout({ resolved, period, quote, locked, note }: Purchase, method: CheckoutMethod | null, open: boolean) {
  const t = useTranslations("paywall")
  const checkout = useCheckout()
  const { ready } = useDiscount()
  const fine = useCheckoutFinePrint(resolved, period, method, quote)
  const external = needsExternalBrowser(useInWechat(), method) && !locked
  const guide = useWechatGuide(open && external, resolved.product.id)
  const pay = () => {
    if (method && !locked && ready) void checkout.start(resolved.product.id, method, quote.cents, quote.discount?.offer.code, resolved.product.revision)
  }
  const bar = {
    label: t("goToPayment"), fine, note, tone: checkoutTone(resolved), status: checkout.status, onClick: pay,
    locked: locked ?? (!ready ? t("readingOffer") : method ? null : t("pricesInUsd")),
  }
  return {
    clearStatus: () => { checkout.clearStatus(); guide.reset() },
    copiedLink: external ? guide.copied : null,
    personalLink: external && guide.personal,
    bar: external ? { ...bar, ...copyLinkBar(t, guide), onClick: (event: MouseEvent<HTMLButtonElement>) => void guide.copy(event.currentTarget.parentElement ?? document.body) } : bar,
  }
}

// Disabled for the moment it takes to learn the partner's slug (use-wechat-guide.ts).
function copyLinkBar(t: ReturnType<typeof useTranslations<"paywall">>, { ready, copied }: { ready: boolean; copied: CopiedLink | null }) {
  const done = copied?.ok === true
  const fine = t(done ? "wechatGuideCopiedHint" : "wechatGuideCopyHint")
  return { label: t(done ? "wechatGuideCopied" : "wechatGuideCopy"), fine, note: null, status: "idle" as const, locked: ready ? null : fine }
}

function useCheckoutFinePrint(resolved: ResolvedPick, period: Period, method: CheckoutMethod | null, { discount, priceUsd }: ReturnType<typeof useProductQuote>) {
  const t = useTranslations("paywall")
  const money = useMoney()
  const channel = usePaymentChannel()
  const price = money(priceUsd)
  if (!method) return ""
  if (resolved.kind !== "plan") return t("finePack", { price })
  if (discount && method !== "alipay" && discount.offer.duration !== "forever") {
    const duration = discountTerm(discount.offer, false, period)
    const term = t(duration.key, duration.values)
    return t("fineDiscount", { price, original: money(resolved.product.priceUsd), period, term })
  }
  const line = planFinePrint(channel, { method, period, price })
  return t(line.key, line.values)
}
