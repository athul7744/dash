"use client";

import { Share2 } from "lucide-react";

import { useToast } from "@/components/toast/ToastProvider";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { canShare, shareText } from "@/lib/shared/share-out";

/** "Share" in an item's menu. Missing where the browser has nowhere to share to. */
export function ShareItem({ title, getText, disabled }: { title?: string; getText: () => string; disabled?: boolean }) {
  const { toast } = useToast();
  if (!canShare()) return null;
  return (
    <DropdownMenuItem
      disabled={disabled}
      onClick={() => void shareText({ title, text: getText() }).catch(() => toast({ message: "Couldn't share that", kind: "failed" }))}
    >
      <Share2 aria-hidden />
      Share
    </DropdownMenuItem>
  );
}
