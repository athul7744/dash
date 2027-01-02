"use client"

import * as React from "react"

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useMediaQuery } from "@/hooks/use-media-query"

/**
 * Something to pick from, such as tags, a date, an icon or a color: a sheet from
 * the bottom on a phone, a popover beside its trigger on a desktop. A field or two
 * to fill in opens inside its card instead (`CardPanel`).
 */
const useIsPhone = () => useMediaQuery("(max-width: 639px)")

function Picker(props: {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  /** Once it has slid in or away. */
  onOpenChangeComplete?: (open: boolean) => void
  children: React.ReactNode
}) {
  return useIsPhone() ? <Dialog {...props} /> : <Popover {...props} />
}

function PickerTrigger(props: React.ComponentProps<"button">) {
  return useIsPhone() ? <DialogTrigger {...props} /> : <PopoverTrigger {...props} />
}

function PickerContent({
  title,
  align = "start",
  className,
  sheetClassName = "gap-3",
  children,
  ...props
}: {
  /** The sheet's title, and the popover's name. */
  title: string
  align?: "start" | "end" | "center"
  /** Of the popover. */
  className?: string
  sheetClassName?: string
  children: React.ReactNode
  "data-app"?: string
}) {
  return useIsPhone() ? (
    <DialogContent className={sheetClassName} {...props}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      {children}
    </DialogContent>
  ) : (
    <PopoverContent aria-label={title} align={align} className={className} {...props}>
      {children}
    </PopoverContent>
  )
}

export { Picker, PickerContent, PickerTrigger }
