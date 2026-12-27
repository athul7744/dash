import type { ReactNode } from "react";

import { Reveal } from "@/components/motion/Reveal";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { cn } from "@/lib/shared/utils";

/**
 * One of Dash's sections. On a phone it is a full-width panel in its app's tint;
 * each slides its rounded top over the foot of the one before, so the extra bottom
 * padding is the strip that gets covered. Wider, it is a plain card in a column.
 * Only what is inside fades in: a fading panel would show a hole in the stack.
 */
export function DashSection({
  app,
  id,
  label,
  action,
  decoration,
  children,
  className,
}: {
  /** Whose colour the panel takes. */
  app: string;
  id?: string;
  label: string;
  /** A link at the label's right. */
  action?: ReactNode;
  /** Drawn behind the content, clipped to the panel. */
  decoration?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      data-app={app}
      aria-label={label}
      className={cn(
        "relative -mt-7 shrink-0 rounded-t-[28px] bg-app-tint px-5 pt-6 pb-[54px] last:grow last:pb-[calc(var(--mobile-bottom-fab-clearance)+1.5rem)] sm:mt-0 sm:rounded-[24px] sm:border sm:border-border sm:bg-card sm:px-7 sm:pt-6 sm:pb-6 sm:last:grow-0 sm:last:pb-6",
        className,
      )}
    >
      {decoration ? (
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-t-[28px] sm:rounded-[24px]">
          {decoration}
        </div>
      ) : null}
      <Reveal className="relative">
        <SectionLabel action={action}>{label}</SectionLabel>
        {children}
      </Reveal>
    </section>
  );
}

/** The quiet links and buttons at the foot of a section: small to look at, a full tap area. */
export const DASH_LINK =
  "inline-flex h-11 items-center gap-[7px] rounded-full text-sm font-medium text-foreground/80 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[15px]";
