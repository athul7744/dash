"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/shared/utils"

/**
 * On is green in every app, never the accent: it says "done", not "this app".
 * The track is drawn at its own size and the hit area reaches past it.
 */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer relative inline-flex h-[30px] w-[50px] shrink-0 cursor-pointer items-center rounded-full p-[3px] outline-none transition-colors after:absolute after:-inset-[7px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[checked]:bg-emerald-500 data-[unchecked]:bg-foreground/25 sm:h-6 sm:w-10",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-6 rounded-full bg-white shadow-sm transition-[translate,scale] duration-200 ease-[cubic-bezier(0.34,1.5,0.64,1)] in-active:scale-x-115 in-active:scale-y-90 data-[checked]:translate-x-5 sm:size-[18px] sm:data-[checked]:translate-x-4"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
