import type { ReactNode } from "react";

import { Drift } from "@/components/shell/Drift";
import { SystemBarColor } from "@/components/shell/SystemBarColor";

/**
 * The filled panel at the top of Quotes and Bookmarks. On a phone it runs to the
 * edges and carries the title row in its own colour (pass a `PhoneTitleRow`, with
 * `phoneTitle="none"` on the AppHeader); on a desktop it is an inset panel.
 */
export function HeroPanel({
  app,
  drift,
  titleRow,
  children,
}: {
  app: string;
  drift: [string, string, string];
  titleRow?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      data-app={app}
      className="relative shrink-0 overflow-hidden rounded-b-[28px] bg-app-tint px-4 pt-[env(safe-area-inset-top,0px)] sm:mx-6 sm:mt-5 sm:rounded-[28px] sm:pt-0"
    >
      {/* From `sm` up the panel is inset, so the page is what meets the bar. */}
      <SystemBarColor media="(max-width: 639px)" />
      <Drift colors={drift} strength={0.4} className="sm:scale-[2.2]" />
      <div className="relative">
        {titleRow}
        {children}
      </div>
    </section>
  );
}
