"use client"

import { XIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { Dialog as DialogPrimitive } from "radix-ui"
import { useLayoutEffect, useRef, type ReactNode } from "react"

import { cn } from "@/core/ui/cn"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/core/ui/drawer"
import { useFocusBackOnClose } from "@/core/ui/use-focus-back-on-close"
import { useMediaQuery } from "@/core/ui/use-media-query"

type Props = {
  open: boolean
  onOpenChange(open: boolean): void
  title: string
  description: ReactNode
  children: ReactNode
  // The paywall (DESIGN §4.5, comps-v3-b): a 920px dialog / a full-height drawer, with `aside`
  // beside the title from md up and `footer` fixed below the scrolling body.
  wide?: boolean
  // Help & feedback (T68): a 640px dialog of fixed height (switching tabs never resizes it) / a
  // full-height drawer. The body has no bottom padding, so a sticky footer can sit on its edge.
  tall?: boolean
  aside?: ReactNode
  footer?: ReactNode
  // A walkthrough that must be seen to the end (the Wishlist tour): no close button, and
  // Escape, the scrim and the drag leave it open until the caller unlocks it.
  locked?: boolean
  // The payment picker is a modal above the paywall. Closing returns focus to its CTA.
  nested?: boolean
  onCloseAutoFocus?(event: Event): void
}

// shadcn's Responsive Dialog pattern (DESIGN §8.4): one component that is a bottom Drawer
// below md and a centred Dialog from md up. Both return focus to the opener on close.
export function ResponsiveSheet({ open, onOpenChange, title, description, children, wide = false, tall = false, aside, footer, locked, nested, onCloseAutoFocus: callerCloseFocus }: Props) {
  const desktop = useMediaQuery("(min-width: 768px)")
  const onCloseAutoFocus = useReturnFocus(open, callerCloseFocus)
  const change = guardClose(onOpenChange, locked)
  const layers = nested ? { overlay: "z-110", content: "z-120" } : { overlay: "z-90", content: "z-100" }
  if (desktop) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={change}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className={cn("scrim-motion fixed inset-0 bg-[var(--scrim)] backdrop-blur-[2px]", layers.overlay)} />
          <DialogPrimitive.Content
            onCloseAutoFocus={onCloseAutoFocus}
            className={cn(
              "dialog-motion shadow-sheet fixed top-1/2 left-1/2 flex -translate-1/2 flex-col rounded-panel bg-popover outline-none",
              dialogSize(wide, tall),
              layers.content,
            )}
          >
            <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", wide ? "px-7 pt-6 pb-5" : tall ? "px-6 pt-6 [scrollbar-gutter:stable]" : "p-4 pt-6")}>
              <SheetHeading title={title} description={description} aside={aside} Title={DialogPrimitive.Title} Description={DialogPrimitive.Description} />
              {children}
            </div>
            {footer}
            <SheetClose Close={DialogPrimitive.Close} hidden={locked} />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    )
  }
  return (
    <Drawer open={open} onOpenChange={change} dismissible={!locked} nested={nested} autoFocus={nested}>
      <DrawerContent
        className={cn((wide || tall) && "h-[calc(100dvh-var(--sat)-var(--sheet-top-room,12px))]", layers.content)}
        overlayClassName={layers.overlay}
        onOpenAutoFocus={nested ? undefined : focusSheet}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <div className={cn("min-h-0 overflow-y-auto overscroll-contain px-4", drawerBodyPad(wide, tall, Boolean(footer)))}>
          <SheetHeading title={title} description={description} aside={aside} Title={DrawerTitle} Description={DrawerDescription} />
          {children}
        </div>
        {footer}
        <SheetClose Close={DrawerClose} hidden={locked} />
      </DrawerContent>
    </Drawer>
  )
}

// vaul leaves focus where it was when a drawer opens (its autoFocus is off so a phone keyboard does
// not jump up for a first field), and Radix's trap only holds focus it has seen inside: Tab went
// on through the page behind (WCAG 2.4.3). The sheet itself takes focus instead; the next Tab
// reaches its first control. The nested payment picker keeps vaul's autoFocus (its method radio).
function focusSheet(event: Event) {
  event.preventDefault()
  if (event.target instanceof HTMLElement) event.target.focus({ preventScroll: true })
}

// These sheets open from state, not a Dialog trigger, and Radix's own return lost focus to <body>
// in some (the paywall over the creation dialog, Account's sheets on desktop; WCAG 2.4.3). The
// control that had focus as the sheet opened gets it back, when it is still on the page; a
// caller's own onCloseAutoFocus that prevents the default decides instead. Opened with nothing
// focused (an address like ?help=new on load), Radix's default stands.
function useReturnFocus(open: boolean, callerCloseFocus: ((event: Event) => void) | undefined) {
  const opener = useRef<HTMLElement | null>(null)
  // Before Radix moves focus into the sheet (its FocusScope does that in a passive effect).
  useLayoutEffect(() => {
    if (!open) return
    const active = document.activeElement
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null
  }, [open])
  // Back as soon as it closes, not after the exit animation; the return below lands on the same
  // control, or wherever a caller's own onCloseAutoFocus sends it.
  useFocusBackOnClose(open, () => opener.current)
  return (event: Event) => {
    callerCloseFocus?.(event)
    if (event.defaultPrevented) return
    const target = opener.current
    opener.current = null
    if (!target?.isConnected) return
    event.preventDefault()
    target.focus({ preventScroll: true })
  }
}

// While locked, every way of closing (Escape, the scrim, the drag) is ignored.
function guardClose(onOpenChange: (open: boolean) => void, locked: boolean | undefined) {
  return (next: boolean) => {
    if (next || !locked) onOpenChange(next)
  }
}

// The drawer body's bottom room. A plain sheet with a footer leaves the bottom safe area to the
// footer, which sits below the body, so it is not counted twice.
function drawerBodyPad(wide: boolean, tall: boolean, footer: boolean): string {
  if (wide) return "flex-1 pb-5"
  if (tall) return "flex-1"
  return footer ? "pb-4" : "pb-[calc(var(--sab)+16px)]"
}

function dialogSize(wide: boolean, tall: boolean): string {
  if (wide) return "max-h-[calc(100dvh-64px)] w-[min(920px,calc(100%-64px))]"
  if (tall) return "h-[min(760px,calc(100dvh-64px))] w-[min(640px,calc(100%-64px))] overflow-hidden"
  return "max-h-[calc(100dvh-48px)] w-[min(480px,calc(100%-32px))]"
}

type HeadingProps = {
  title: string
  description: ReactNode
  aside: ReactNode
  Title: typeof DialogPrimitive.Title | typeof DrawerTitle
  Description: typeof DialogPrimitive.Description | typeof DrawerDescription
}

// Title and description; an `aside` (the paywall's billing toggle) goes below them on phones
// and to their right from md, clear of the close button.
function SheetHeading({ title, description, aside, Title, Description }: HeadingProps) {
  return (
    <div className={cn(aside ? "md:flex md:items-start md:justify-between md:gap-6 md:pr-12" : undefined)}>
      <div className="min-w-0">
        <Title className={cn("font-display text-h1 leading-[1.05]", aside ? "mr-12 md:mr-0" : "mr-12")}>{title}</Title>
        <Description className={cn("mt-1 text-caption text-muted-foreground", aside && "mt-2 text-body leading-[1.45] md:max-w-[44ch]")}>{description}</Description>
      </div>
      {aside}
    </div>
  )
}

type CloseComponent = typeof DialogPrimitive.Close | typeof DrawerClose

// 44px close target with a 30px bone disc, top right. vaul keeps its own dialog context, so
// each variant closes with its own Close.
function SheetClose({ Close, hidden }: { Close: CloseComponent; hidden?: boolean }) {
  const t = useTranslations("app.sheet")
  if (hidden) return null
  return (
    <Close aria-label={t("close")} className="absolute top-3 right-3 z-20 grid size-11 place-items-center rounded-full text-bone-dim">
      <span className="grid size-[30px] place-items-center rounded-full bg-wash-strong">
        <XIcon className="size-4" strokeWidth={2.2} aria-hidden="true" />
      </span>
    </Close>
  )
}
