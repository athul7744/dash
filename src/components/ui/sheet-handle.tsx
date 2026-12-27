"use client"

import * as React from "react"

import { cn } from "@/lib/shared/utils"

/**
 * What turns a centred dialog into a sheet on a phone. It sits on the bottom edge
 * (or on the keyboard, which `--keyboard-inset` measures) because that is where
 * the thumb already is.
 */
export const SHEET_CLASS =
  "max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-[var(--keyboard-inset,0px)] max-sm:left-0 max-sm:max-h-[min(92dvh,calc(100dvh-var(--keyboard-inset,0px)-1rem))] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:overflow-y-auto max-sm:rounded-b-none max-sm:rounded-t-[28px] max-sm:px-5 max-sm:pt-7 max-sm:pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] max-sm:duration-200"

export const SHEET_MOTION_CLASS =
  "max-sm:data-open:zoom-in-100 max-sm:data-open:slide-in-from-bottom max-sm:data-closed:zoom-out-100 max-sm:data-closed:slide-out-to-bottom"

/** Past this many pixels, letting go closes the sheet; short of it, it springs back. */
const DISMISS_PX = 72

/**
 * The grab handle. Tapping it closes the sheet; so does dragging it down.
 *
 * Rendered as a dialog's Close, which supplies `onClick`. A tap reaches it as an
 * ordinary click; a drag has to press it itself, since a touch browser sends no
 * click once the finger has travelled. It is hidden from
 * assistive tech and the tab order because every sheet also has a real way out.
 */
export function SheetHandle({ className, onClick, ...props }: React.ComponentProps<"div">) {
  const start = React.useRef<number | null>(null)
  const travelled = React.useRef(0)
  const pressing = React.useRef(false)

  const popupOf = (el: HTMLElement) =>
    el.closest<HTMLElement>('[data-slot="dialog-content"]')

  const settle = (el: HTMLElement) => {
    start.current = null
    const popup = popupOf(el)
    if (popup) popup.style.translate = ""
  }

  return (
    <div
      {...props}
      aria-hidden
      tabIndex={-1}
      data-slot="sheet-handle"
      className={cn(
        "absolute inset-x-0 top-0 z-10 mx-auto flex h-7 w-28 touch-none items-center justify-center outline-none sm:hidden",
        className
      )}
      onPointerDown={(e) => {
        start.current = e.clientY
        travelled.current = 0
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (start.current === null) return
        travelled.current = Math.max(0, e.clientY - start.current)
        const popup = popupOf(e.currentTarget)
        if (popup) popup.style.translate = `0 ${travelled.current}px`
      }}
      onPointerUp={(e) => {
        const far = start.current !== null && travelled.current >= DISMISS_PX
        settle(e.currentTarget)
        if (!far) return
        pressing.current = true
        e.currentTarget.click()
        pressing.current = false
      }}
      onPointerCancel={(e) => settle(e.currentTarget)}
      onClick={(e) => {
        // A mouse does send a click after a drag, which has had its say by then.
        if (!pressing.current && travelled.current > 6) return
        onClick?.(e)
      }}
    >
      <span className="h-1 w-10 rounded-full bg-muted-foreground/45" />
    </div>
  )
}
