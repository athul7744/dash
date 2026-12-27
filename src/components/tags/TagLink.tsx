"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

/** Change the address without asking the server for anything. */
export function goToTags(href: string): void {
  window.history.pushState(null, "", href);
}

/**
 * A link from one tag page to another. They all share one screen that reads its
 * tag off the address, so following one only has to change the address: it is
 * instant and works offline, while a middle click still opens a real page.
 */
export function TagLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return (
    <Link
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        event.preventDefault();
        goToTags(href);
      }}
      {...props}
    />
  );
}
