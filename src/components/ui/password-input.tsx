"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/shared/utils";

/** A password field with a button that shows what was typed. */
export function PasswordInput({ className, disabled, ...props }: Omit<React.ComponentProps<typeof Input>, "type">) {
  const [isShown, setIsShown] = useState(false);
  const Icon = isShown ? EyeOff : Eye;
  return (
    <div className="relative">
      <Input
        type={isShown ? "text" : "password"}
        // Shown, it is plain text to the keyboard, which must not correct or learn it.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        disabled={disabled}
        className={cn("pr-12 max-sm:pr-14 [&::-ms-reveal]:hidden", className)}
        {...props}
      />
      <button
        type="button"
        aria-label={isShown ? "Hide password" : "Show password"}
        title={isShown ? "Hide password" : "Show password"}
        disabled={disabled}
        // Keeps the keyboard up and the caret where it is.
        onPointerDown={(event) => event.preventDefault()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setIsShown(!isShown)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 max-sm:w-[52px]"
      >
        <Icon className="size-[18px]" aria-hidden />
      </button>
    </div>
  );
}
