"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown, Star, type LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { dragProps } from "@/components/notes/folders/folder-drag";
import { AnimatedList, MotionListItem } from "@/components/motion/AnimatedList";
import { useImageSource } from "@/hooks/use-image-source";
import { LockMark } from "@/components/notes/locked/LockMark";
import { isLocked } from "@/lib/notes/locked/content";
import type { OverviewView } from "@/lib/notes/overview-view";
import { SPRING_SOFT } from "@/lib/shared/motion";
import { starred } from "@/lib/shared/flourish";
import { nearScreen } from "@/lib/shared/near-screen";
import { cn } from "@/lib/shared/utils";
import { getTagColorClasses, getTagDotClass } from "@/lib/tasks/colors";

import { PageIcon, selectPageOnClick } from "./ui";
import { formatTimestampLabel, parseProperties } from "./utils";
import type { NormalizedNotePage, NoteTag } from "./types";

type ItemProps = {
  page: NormalizedNotePage;
  onSelectPage: (pageId: string) => void;
  onToggleFavorite: (page: NormalizedNotePage) => void;
};

type ListProps = Omit<ItemProps, "page"> & {
  view: OverviewView;
  pages: NormalizedNotePage[];
  /** Whether the items come in one by one, rather than be there from the start. */
  animate: boolean;
};

function isFavorited(page: NormalizedNotePage) {
  return parseProperties(page.properties).favorite === true;
}

/** The page's icon on its first tag's colour. */
function PageTile({ page, className }: { page: NormalizedNotePage; className?: string }) {
  const color = page.tags[0]?.color;
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-[10px]", color ? getTagColorClasses(color) : "bg-accent text-muted-foreground", className)}>
      <PageIcon emoji={page.emoji} size={20} className="size-5 leading-none" fallbackClassName="text-current" />
    </span>
  );
}

/** Tags as a dot and a name: quieter than pills, for lists with one set per row. */
export function TagDots({ tags, className, tight = false, unnamed = false }: { tags: NoteTag[]; className?: string; /** Dots alone, where a row has no room for names. */ unnamed?: boolean; /** Name only the first on a phone, where the rest have no room. */ tight?: boolean }) {
  if (tags.length === 0) return null;
  return (
    <span className={cn("flex min-w-0 items-center gap-2 overflow-hidden", className)}>
      {tags.map((tag, index) => (
        <span key={tag.key} title={tag.name} className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn("size-2 shrink-0 rounded-full", getTagDotClass(tag.color))} aria-hidden />
          <span className={cn("truncate", unnamed ? "sr-only" : tight && index > 0 && "max-sm:sr-only")}>{tag.name}</span>
        </span>
      ))}
    </span>
  );
}

/** Lit on a favorite. On the rest it waits for the pointer, where there is one. */
function FavoriteStar({ page, onToggleFavorite, className }: Omit<ItemProps, "onSelectPage"> & { className?: string }) {
  const reduce = useReducedMotion();
  const isFavorite = isFavorited(page);
  return (
    <motion.button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        starred(event.currentTarget, !isFavorite);
        onToggleFavorite(page);
      }}
      whileTap={reduce ? undefined : { scale: 0.82 }}
      transition={SPRING_SOFT}
      aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
      aria-pressed={isFavorite}
      className={cn(
        "pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full outline-none transition-smooth focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring sm:size-9",
        isFavorite ? "text-app" : "text-muted-foreground hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100",
        className,
      )}
    >
      <Star className={cn("size-[18px]", isFavorite && "fill-current")} aria-hidden />
    </motion.button>
  );
}

/** Covers its card, under content that lets the pointer through. */
function CardLink({ page, onSelectPage, className }: Omit<ItemProps, "onToggleFavorite"> & { className?: string }) {
  return (
    <Link
      href={`/notes/${page.id}`}
      {...dragProps("note", page.id)}
      onClick={selectPageOnClick(onSelectPage, page.id)}
      className={cn("absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      aria-label={`Open ${page.title || "Untitled note"}${isLocked(parseProperties(page.properties)) ? ", locked" : ""}`}
    />
  );
}

/* ============================ Sections ============================ */

/** Calls `onVisible` when scrolled near: how the list loads as you go. */
export function InfiniteSentinel({ enabled, onVisible }: { enabled: boolean; onVisible: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onVisible();
      },
      nearScreen(240),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled, onVisible]);

  if (!enabled) return null;
  return <div ref={ref} aria-hidden="true" className="h-4 w-full" />;
}

export function Section({
  icon: Icon,
  iconClass = "text-muted-foreground",
  label,
  count,
  collapsed,
  onToggleCollapse,
  accessory,
  children,
}: {
  icon: LucideIcon;
  iconClass?: string;
  label: string;
  count: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  /** A control at the far end of the heading's row. */
  accessory?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="flex items-center gap-3">
      <h2 className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className="flex h-11 w-full items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9"
        >
          <Icon className={cn("size-[17px] shrink-0", iconClass)} aria-hidden />
          <span className="font-heading text-[17px] font-bold">{label}</span>
          {count > 0 ? <span className="text-[13px] text-muted-foreground tabular-nums">{count}</span> : null}
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", collapsed && "-rotate-90")} aria-hidden />
        </button>
      </h2>
      {accessory}
      </div>
      <div className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out", collapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100")}>
        <div className="-m-1 min-h-0 min-w-0 overflow-hidden p-1" inert={collapsed}>
          <div className="pt-2">{children}</div>
        </div>
      </div>
    </section>
  );
}

/* ============================ List ============================ */

function PageRow({ page, onSelectPage, onToggleFavorite }: ItemProps) {
  const updated = formatTimestampLabel(page.updated_at)?.relative;

  return (
    <div className="group relative">
      <CardLink page={page} onSelectPage={onSelectPage} className="rounded-xl" />
      <div className="pointer-events-none relative flex items-center gap-3 rounded-xl py-2.5 pr-1 pl-2.5 transition-smooth group-hover:bg-accent/60">
        <PageTile page={page} />
        <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
          <span className="block truncate text-base font-semibold sm:max-w-[45%] sm:shrink-0 sm:text-[15px]">{page.title || "Untitled note"}<LockMark page={page} /></span>
          {page.summary ? <span className="block min-w-0 truncate text-sm text-muted-foreground sm:flex-1">{page.summary}</span> : null}
          <TagDots tags={page.tags} className="max-sm:mt-1 sm:hidden" />
        </div>
        <TagDots tags={page.tags} className="max-w-56 max-sm:hidden" />
        {updated ? <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{updated}</span> : null}
        <FavoriteStar page={page} onToggleFavorite={onToggleFavorite} />
      </div>
    </div>
  );
}

function RowList({ pages, animate, ...props }: Omit<ListProps, "view">) {
  return (
    <AnimatedList enter={animate} className="rounded-[18px] border border-border bg-card p-1">
      {pages.map((page) => (
        <MotionListItem key={page.id} className="border-t border-border first:border-t-0">
          <PageRow page={page} {...props} />
        </MotionListItem>
      ))}
    </AnimatedList>
  );
}

/* ============================ Gallery ============================ */

/** A card's banner, at the crop its page uses. */
function CardBanner({ attachmentId, align }: { attachmentId: string; align: number }) {
  const { url, isMissing } = useImageSource(attachmentId);
  // Its place is held while it loads: a row growing late moves every note under it.
  if (!url) return isMissing ? null : <div data-slot="banner-space" className="h-[70px] shrink-0 bg-app-tint sm:h-24" />;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading="lazy" className="h-[70px] w-full shrink-0 object-cover sm:h-24" style={{ objectPosition: `50% ${align}%` }} />
  );
}

function GalleryCard({ page, onSelectPage, onToggleFavorite }: ItemProps) {
  const updated = formatTimestampLabel(page.updated_at)?.relative;

  return (
    <article className="group relative h-full">
      <CardLink page={page} onSelectPage={onSelectPage} className="rounded-[18px]" />
      <div className="pointer-events-none relative flex h-full min-h-36 flex-col overflow-hidden rounded-[18px] border border-border bg-card transition-smooth group-hover:border-foreground/25">
        {/* Only for a page that has one, so a plain card looks nothing up. */}
        {page.bannerAttachmentId ? <CardBanner attachmentId={page.bannerAttachmentId} align={page.bannerAlign} /> : null}
        <div className="flex flex-1 flex-col px-3.5 pt-3 pb-3 sm:px-4 sm:pb-3.5">
          <div className="flex h-7 items-center justify-between">
            <PageIcon emoji={page.emoji} size={24} className="size-6 leading-none" fallbackClassName="text-muted-foreground" />
            <FavoriteStar page={page} onToggleFavorite={onToggleFavorite} className="-mr-3" />
          </div>
          <h3 className="mt-2 line-clamp-2 font-heading text-lg leading-tight font-bold [overflow-wrap:anywhere]">{page.title || "Untitled note"}<LockMark page={page} /></h3>
          {page.summary ? <p className="mt-1.5 line-clamp-3 text-sm leading-[1.45] text-muted-foreground [overflow-wrap:anywhere]">{page.summary}</p> : null}
          <div className="mt-auto flex items-center gap-2 pt-3">
            <TagDots tags={page.tags} tight className="flex-1" />
            {updated ? <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{updated}</span> : null}
          </div>
        </div>
      </div>
    </article>
  );
}

function GalleryGrid({ pages, animate, ...props }: Omit<ListProps, "view">) {
  return (
    <AnimatedList enter={animate} className="grid grid-cols-2 gap-3 sm:gap-[18px] sm:[grid-template-columns:repeat(auto-fill,minmax(15.5rem,1fr))]">
      {pages.map((page) => (
        <MotionListItem key={page.id} className="min-w-0">
          <GalleryCard page={page} {...props} />
        </MotionListItem>
      ))}
    </AnimatedList>
  );
}

/* ============================ Timeline ============================ */

function FavoritePins({ pages, onSelectPage, onToggleFavorite }: Omit<ListProps, "view">) {
  return (
    <div className="flex flex-wrap gap-2">
      {pages.map((page) => (
        <div key={page.id} className="group relative max-w-full">
          <CardLink page={page} onSelectPage={onSelectPage} className="rounded-full" />
          <div className="pointer-events-none relative flex h-11 items-center gap-2 rounded-full border border-border bg-card pl-1.5 transition-smooth group-hover:border-foreground/25">
            <PageTile page={page} className="size-8 rounded-full" />
            <span className="max-w-44 truncate text-sm font-medium">{page.title || "Untitled note"}<LockMark page={page} /></span>
            <FavoriteStar page={page} onToggleFavorite={onToggleFavorite} className="-ml-1.5" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SpineNode({ page, onSelectPage, onToggleFavorite }: ItemProps) {
  const updated = formatTimestampLabel(page.updated_at)?.relative;
  const dotClass = page.tags[0] ? getTagDotClass(page.tags[0].color) : "bg-muted-foreground/50";

  return (
    <div className="group relative pl-7">
      <CardLink page={page} onSelectPage={onSelectPage} className="rounded-lg" />
      <span className={cn("pointer-events-none absolute top-1.5 left-[2px] size-2.5 rounded-full ring-4 ring-background", dotClass)} aria-hidden="true" />
      <div className="pointer-events-none relative">
        <div className="text-[13px] text-muted-foreground tabular-nums">{updated}</div>
        <div className="flex items-center gap-2">
          <PageIcon emoji={page.emoji} size={18} className="size-[18px] shrink-0 leading-none" fallbackClassName="text-muted-foreground" />
          <h3 className="min-w-0 truncate font-heading text-lg font-bold">{page.title || "Untitled note"}<LockMark page={page} /></h3>
          <TagDots tags={page.tags} className="max-sm:hidden" />
          <FavoriteStar page={page} onToggleFavorite={onToggleFavorite} className="ml-auto" />
        </div>
        {page.summary ? <p className="line-clamp-2 max-w-[60ch] text-sm leading-relaxed text-muted-foreground">{page.summary}</p> : null}
        <TagDots tags={page.tags} className="mt-1.5 sm:hidden" />
      </div>
    </div>
  );
}

function SpineList({ pages, animate, ...props }: Omit<ListProps, "view">) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-3 bottom-3 left-[7px] w-px bg-border" aria-hidden="true" />
      <AnimatedList enter={animate} className="space-y-4">
        {pages.map((page) => (
          <MotionListItem key={page.id}>
            <SpineNode page={page} {...props} />
          </MotionListItem>
        ))}
      </AnimatedList>
    </div>
  );
}

/* ============================ By view ============================ */

export function FavoritesList({ view, ...props }: ListProps) {
  if (view === "spine") return <FavoritePins {...props} />;
  if (view === "rows") return <RowList {...props} />;
  return <GalleryGrid {...props} />;
}

export function RecentList({ view, ...props }: ListProps) {
  if (view === "spine") return <SpineList {...props} />;
  if (view === "rows") return <RowList {...props} />;
  return <GalleryGrid {...props} />;
}
