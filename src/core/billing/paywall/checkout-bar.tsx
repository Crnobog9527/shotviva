"use client"

import { useTranslations } from "next-intl"
import type { MouseEvent } from "react"

import { Link } from "../../i18n/ui"
import { buttonVariants } from "../../ui/button"
import { cn } from "../../ui/cn"
import { usePaymentChannel } from "./channel-context"
import type { CheckoutStatus } from "./use-checkout"

// The button follows the pick (comps-v3-b paywall.html): safelight for Pro, gold foil for Max,
// bone for Starter and the packs.
export type CheckoutTone = "primary" | "gold" | "bone"

// `locked`: the pick is the member's own plan or a lower one (T66); the button stays put but
// cannot be pressed, and the fine print says why. `note`: what an upgrade does, on its own line.
type Props = { label: string; fine: string; note: string | null; tone: CheckoutTone; status: CheckoutStatus; locked: string | null; onClick(event: MouseEvent<HTMLButtonElement>): void; compact?: boolean }

const wide = {
  bar: "md:grid md:grid-cols-[1fr_auto] md:items-center md:gap-x-6 md:px-7",
  button: "md:col-start-2 md:row-start-1 md:w-auto md:min-w-80",
  fine: "md:col-start-1 md:row-start-1 md:mt-0 md:text-left",
}
const stacked = { bar: "", button: "", fine: "" }

// The sheet's footer, outside its scroll area so it never moves: the one primary and its fine
// print. Stacked on phones; from md the fine print sits left and the button right.
export function CheckoutBar({ label, fine, note, tone, status, locked, onClick, compact }: Props) {
  const t = useTranslations("paywall")
  const pending = status === "pending"
  const layout = compact ? stacked : wide
  return (
    <div className={cn(
      "flex-none bg-popover px-4 pt-3 pb-[calc(var(--sab)+8px)] shadow-[inset_0_1px_0_var(--border)] md:rounded-b-panel md:pb-4",
      layout.bar,
    )}>
      <button
        type="button"
        onClick={onClick}
        disabled={pending || locked !== null}
        aria-busy={pending}
        className={buttonVariants({
          variant: tone === "primary" ? "cta" : "cta-neutral",
          size: "cta",
          className: cn(layout.button, tone === "gold" && "bg-[image:var(--chrome)] text-[var(--tier-max-ink)]"),
        })}
      >
        {pending ? t("redirecting") : label}
      </button>
      <p className={cn("mt-2 text-center text-caption leading-[1.4] text-muted-foreground", layout.fine)} aria-live="polite">
        {locked ? <span className="text-foreground">{locked}</span> : <FineLine status={status} fine={fine} />}
        {note && !locked && status !== "refused" ? <span className="mt-0.5 block text-bone-dim">{note}</span> : null}
      </p>
    </div>
  )
}

// A Waffo page cannot be closed from our side: its discount stays held until it expires (30 minutes).
function InUse() {
  const t = useTranslations("paywall")
  const waffo = usePaymentChannel() === "waffo"
  return <span className="text-foreground">{t(waffo ? "codeCheckoutInUseWaffo" : "codeCheckoutInUse")}</span>
}

// The fine print, or what went wrong: a failed start, or the server refusing a plan that is
// not higher than the one held, with the way to manage it.
function FineLine({ status, fine }: { status: CheckoutStatus; fine: string }) {
  const t = useTranslations("paywall")
  if (status === "floor") return <span className="text-foreground">{t("codeCheckoutFloor")}</span>
  if (status === "org_member") return <span className="text-foreground">{t("orgMemberCheckout")}</span>
  if (status === "offer_changed") return <span className="text-foreground">{t("codeCheckoutChanged")}</span>
  if (status === "in_use") return <InUse />
  if (status === "error") return <span className="text-destructive">{t("error")}</span>
  if (status !== "refused") return <>{fine}</>
  return (
    <span className="text-foreground">
      {t("downgradeRefused")}{" "}
      <Link href="/account" className="font-medium text-primary underline underline-offset-3">
        {t("goToAccount")}
      </Link>
    </span>
  )
}
