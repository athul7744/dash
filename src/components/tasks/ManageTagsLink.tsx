import Link from "next/link";
import { Tags } from "lucide-react";

import { HEADER_ACTION } from "@/components/ui/tool-button";
import { cn } from "@/lib/shared/utils";

/** The desktop header's way to the tags page. Where the header is narrow, the More menu's is enough. */
export function ManageTagsLink() {
  return (
    <Link
      href="/tags"
      aria-label="Manage tags"
      title="Manage tags"
      className={cn(HEADER_ACTION, "max-lg:hidden")}
    >
      <Tags className="size-[17px]" aria-hidden />
      <span className="max-xl:hidden">Tags</span>
    </Link>
  );
}
