"use client";

import Link from "next/link";
import { BookDown, Layers, Loader2, Square } from "lucide-react";

import { HEADER_ACTION } from "@/components/ui/tool-button";
import { useToast } from "@/components/toast/ToastProvider";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useSavingArticles, useUnsavedArticles } from "@/hooks/use-article";
import { useBookmarks } from "@/hooks/use-bookmarks";
import { saveArticles, savingArticles } from "@/lib/bookmarks/article";

/** For many bookmarks at once: sort them one by one, and keep the text of every page. As menu items on a phone, in the header on a desktop. */
export function BookmarkTools({ placement }: { placement: "phone" | "desktop" }) {
  const { bookmarks } = useBookmarks();
  const unsaved = useUnsavedArticles(bookmarks);
  const saving = useSavingArticles();
  const { toast } = useToast();

  const saveAll = async () => {
    toast({ message: `Saving ${unsaved.length} articles. You can keep using Dash.`, kind: "done" });
    const missed = await saveArticles(unsaved);
    if (missed > 0) toast({ message: `${missed} ${missed === 1 ? "page" : "pages"} didn’t answer`, kind: "failed" });
    else toast({ message: "Articles saved", kind: "done" });
  };
  const save = saving
    ? { label: `Stop saving, ${saving.done} of ${saving.total}`, icon: placement === "phone" ? Square : Loader2, onClick: savingArticles.stop }
    : unsaved.length > 0
      ? { label: `Save ${unsaved.length} offline`, icon: BookDown, onClick: () => void saveAll() }
      : null;

  if (placement === "phone") {
    return (
      <>
        <DropdownMenuItem render={<Link href="/bookmarks/sort" />}>
          <Layers aria-hidden />
          Sort one by one
        </DropdownMenuItem>
        {save ? (
          <DropdownMenuItem onClick={save.onClick}>
            <save.icon aria-hidden />
            {save.label}
          </DropdownMenuItem>
        ) : null}
      </>
    );
  }
  return (
    <>
      <Link href="/bookmarks/sort" aria-label="Sort one by one" title="Sort one by one" className={HEADER_ACTION}>
        <Layers className="size-[17px]" aria-hidden />
        <span className="max-xl:hidden">Sort</span>
      </Link>
      {save ? (
        <button type="button" onClick={save.onClick} aria-label={save.label} title={save.label} className={HEADER_ACTION}>
          <save.icon className={saving ? "size-[17px] animate-spin" : "size-[17px]"} aria-hidden />
          <span className="max-xl:hidden">{saving ? `${saving.done} of ${saving.total}` : "Save offline"}</span>
        </button>
      ) : null}
    </>
  );
}
