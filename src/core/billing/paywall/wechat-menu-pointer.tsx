"use client"

import { createPortal } from "react-dom"

// While the WeChat guide is on screen (wechat-browser-guide.tsx): the page behind the payment sheet
// dims further, and an arrow with its own callout points at WeChat's 「···」 button, which sits in
// WeChat's title bar just above the page's top-right corner (Owner 2026-12-09). Nothing here takes a
// tap: the sheet stays usable, and the guide's text already says the same for screen readers.
// Layers: above the checkout sheet's backdrop (z-110), below its content (z-120); the pointer above
// both (responsive-sheet.tsx).
// The guide only appears once the browser knows it is WeChat, so there is no server render to match.
export function WechatMenuPointer({ label }: { label: string }) {
  if (typeof document === "undefined") return null
  return createPortal(
    <div aria-hidden="true">
      <div className="pointer-events-none fixed inset-0 z-[115] bg-black/55" />
      <div className="pointer-events-none fixed top-[calc(var(--sat)+16px)] right-3 z-[130] flex flex-col items-end">
        <svg viewBox="0 0 64 64" className="mr-1 size-14 text-foreground motion-safe:animate-bounce" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 58 C 18 34, 30 18, 50 8" />
          <path d="M36 7 L 51 7 L 46 21" />
        </svg>
        <p className="mt-1 max-w-[15rem] rounded-control bg-foreground px-3 py-2 text-body font-semibold text-background shadow-lg">{label}</p>
      </div>
    </div>,
    document.body,
  )
}
