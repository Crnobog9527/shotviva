"use client"

import { useTranslations } from "next-intl"

import { WechatMenuPointer } from "./wechat-menu-pointer"

// Inside WeChat's browser no payment can be finished, so a picked method shows the way to the
// phone's own browser instead of a checkout. The copy button is the sheet's primary
// (paywall-checkout.tsx). Same emphasis as the over-cap line. `personal`: the link carries the
// buyer's sign-in hand-off (use-wechat-guide.ts), so the last step is the text code, and the guide
// says the link is theirs alone for 10 minutes. The page behind dims and an arrow points at WeChat's
// 「···」 (wechat-menu-pointer.tsx).
export function WechatBrowserGuide({ subject, failedLink, personal = false }: { subject: "card" | "both" | "alipay"; failedLink: string | null; personal?: boolean }) {
  const t = useTranslations("paywall")
  const steps = ["wechatGuideStep1", "wechatGuideStep2", personal ? "wechatGuideStep3Handoff" : "wechatGuideStep3"] as const
  return (
    <div role="note" className="mt-3 rounded-control px-3 py-3 text-caption text-foreground shadow-[inset_0_0_0_1.5px_var(--bone-dim)]">
      <WechatMenuPointer label={t("wechatGuidePointer")} />
      <p className="text-body font-semibold">{t("wechatGuideTitle")}</p>
      <p className="mt-1 text-muted-foreground">{t("wechatGuideWhy", { subject })}</p>
      <ol className="mt-2 grid gap-1.5">
        {steps.map((key, i) => (
          <li key={key} className="flex items-center gap-2 font-medium">
            <span aria-hidden="true" className="grid size-5 flex-none place-items-center rounded-full bg-wash-strong text-caption tabular-nums">{i + 1}</span>
            {t(key)}
          </li>
        ))}
      </ol>
      {personal ? <p className="mt-2 text-muted-foreground">{t("wechatGuidePersonal")}</p> : null}
      {failedLink ? (
        <p className="mt-2" aria-live="polite">
          {t("wechatGuideCopyFailed")}
          <span className="mt-1 block font-mono break-all select-all">{failedLink}</span>
        </p>
      ) : null}
    </div>
  )
}
