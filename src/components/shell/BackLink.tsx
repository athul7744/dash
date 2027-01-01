"use client";

import { ArrowLeft } from "lucide-react";

import { useBack } from "@/hooks/use-back";
import { cn } from "@/lib/shared/utils";

/** The way back on a desktop, first on a page below an app's front one. A phone has the arrow in its title row. */
export function BackLink({ to, onClick, className }: { /** Where it leads when nothing of Dash came before. */ to: string; /** Instead of leaving the page. */ onClick?: () => void; className?: string }) {
  const back = useBack(to);
  return (
    <button
      type="button"
      onClick={onClick ?? back}
      className={cn(
        "-ml-2.5 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full pr-3.5 pl-2.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:hidden",
        className,
      )}
    >
      <ArrowLeft className="size-4" aria-hidden />
      Back
    </button>
  );
}
