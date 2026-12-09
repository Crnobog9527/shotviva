"use client"

import { useEffect } from "react"
import { createPortal } from "react-dom"

// While the WeChat guide is on screen (wechat-browser-guide.tsx): the page behind the payment sheet
// dims further, and a callout with an arrow points at WeChat's 「···」 button, which sits in WeChat's
// title bar just above the page's top-right corner (Owner 2026-12-09). Nothing here takes a tap: the
// sheet stays usable, and the guide's text already says the same for screen readers.
// Layers: above the checkout sheet's backdrop (z-110), below its content (z-120); the pointer above
// both (responsive-sheet.tsx). The sheet leaves the pointer's strip free (--sheet-top-room,
// ui/drawer.tsx), so on a short phone it never covers the sheet's title or close button.
// The guide only appears once the browser knows it is WeChat, so there is no server render to match.
const ROOM = "100px"

export function WechatMenuPointer({ label }: { label: string }) {
  useEffect(() => {
    const root = document.documentElement.style
    root.setProperty("--sheet-top-room", ROOM)
    return () => {
      root.removeProperty("--sheet-top-room")
    }
  }, [])
  if (typeof document === "undefined") return null
  return createPortal(
    <div aria-hidden="true">
      <div className="pointer-events-none fixed inset-0 z-[115] bg-black/55" />
      <div className="pointer-events-none fixed top-[calc(var(--sat)+10px)] right-2 z-[130] flex items-start gap-1">
        <p className="mt-6 max-w-[16rem] rounded-control text-balance bg-foreground px-3 py-2 text-body leading-snug font-semibold text-background shadow-lg">{label}</p>
        <svg viewBox="0 0 64 64" className="size-12 flex-none text-foreground motion-safe:animate-bounce" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 58 C 18 34, 30 18, 50 8" />
          <path d="M36 7 L 51 7 L 46 21" />
        </svg>
      </div>
    </div>,
    document.body,
  )
}
