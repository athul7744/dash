import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/shared/utils";

/**
 * The top of an add form: its title and the field you write in, set straight on the
 * item's own colour with its mark behind, as a quote is on its poster. It reads the
 * accent of the nearest `data-app`.
 */
export function FormHead({
  mark: Mark,
  title,
  inset = false,
  tint,
  className,
  children,
}: {
  /** The item's icon, or a quotation mark. */
  mark: LucideIcon | "“";
  title?: ReactNode;
  /** Stand as a panel on a page, rather than fill the top of a dialog. */
  inset?: boolean;
  /** A named color's background class, for an item that has its own color. */
  tint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative bg-app-tint px-5 pb-5 transition-colors duration-300",
        inset ? "rounded-[18px] pt-5" : "-mx-5 -mt-7 pt-7 sm:-mx-6 sm:-mt-6 sm:rounded-t-[28px] sm:px-6 sm:pt-6",
        className,
      )}
    >
      {/* Its own layer, so clipping the mark doesn't clip a menu under the field. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] text-app select-none">
        {tint ? <span className={cn("absolute inset-0 opacity-20 transition-colors duration-300", tint)} /> : null}
        {typeof Mark === "string" ? (
          <span className="absolute -top-1 right-12 font-heading text-[150px] leading-none opacity-20">{Mark}</span>
        ) : (
          <Mark className="absolute -right-3 -bottom-6 size-[104px] -rotate-12 opacity-15" strokeWidth={1.75} />
        )}
      </span>
      <div className="relative flex min-w-0 flex-col gap-3">
        {title}
        {children}
      </div>
    </div>
  );
}
