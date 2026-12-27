"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, Flag } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { HighlightDialog } from "@/components/day/HighlightDialog";
import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { TagColorMark } from "@/components/tags/TagColorMark";
import { EmptyState } from "@/components/shell/EmptyState";
import { ManageTagsLink } from "@/components/tasks/ManageTagsLink";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useHighlightsByYear } from "@/hooks/use-highlights";
import { useAllTags } from "@/hooks/use-tags";
import { yearApp } from "@/lib/shared/destinations";
import { type Highlight } from "@/lib/highlights/highlights";
import { tagColors } from "@/lib/tasks/colors";
import { localDayFromKey } from "@/lib/tracker/day-keys";
import { cn } from "@/lib/shared/utils";

/** Small counts as words, as a sentence would have them. */
const COUNTS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/**
 * The year list: every highlight, under its month, one year at a time down the
 * page and the newest first.
 *
 * A highlight opens its own editor — this page is where the year is read and
 * corrected, while the day itself is one click away from the day surface. Years
 * with nothing in them are not rendered, so the page reads as the years that had
 * turning points rather than a wall of empty headings.
 */
export default function YearPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { years, isLoading } = useHighlightsByYear();
  const { tags: allTags } = useAllTags();

  const availableYears = useMemo(() => years.map((entry) => entry.year), [years]);
  const currentYear = new Date().getFullYear();

  // `?year=` is the whole selection: the newest year is the default and is the one
  // state with no param, so the list is deep-linkable and the back button walks
  // the years. Nothing is copied into state.
  const requestedYear = Number(searchParams.get("year"));
  const urlYear = Number.isFinite(requestedYear) && requestedYear > 0 ? requestedYear : null;
  const selectedYear = urlYear ?? availableYears[0] ?? currentYear;

  // Scroll the deep-linked year into view once, when its section exists.
  const scrolledForRef = useRef<number | null>(null);
  useEffect(() => {
    if (urlYear == null || scrolledForRef.current === urlYear) return;
    const section = document.getElementById(`year-${urlYear}`);
    if (!section) return;
    scrolledForRef.current = urlYear;
    section.scrollIntoView({ block: "start" });
  }, [urlYear, years.length]);

  const chooseYear = (year: number) => {
    document.getElementById(`year-${year}`)?.scrollIntoView({ block: "start" });
    const params = new URLSearchParams(searchParams.toString());
    const isLatest = year === availableYears[0];
    if (isLatest) params.delete("year");
    else params.set("year", String(year));
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  // Marking from here writes to today; a card opens its own event for editing.
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Highlight | null>(null);
  const today = useMemo(() => new Date(), []);

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-background">
      <AppHeader
        app={yearApp}
        mainAction={{ label: "Mark today", icon: Flag, onClick: openCreate }}
        actions={<ManageTagsLink />}
      />

      <main className="flex-1 overflow-x-hidden overflow-y-auto px-[var(--app-gutter-x)] pt-5 pb-[var(--mobile-bottom-fab-clearance)] sm:pt-8 sm:pb-16">
        <div className="mx-auto flex max-w-4xl gap-12">
          {/* Year rail (desktop) — the years that exist, newest first. */}
          {years.length > 1 ? (
            <nav aria-label="Years" className="sticky top-0 hidden h-fit w-28 shrink-0 flex-col gap-0.5 lg:flex">
              {years.map((entry) => (
                <button
                  key={entry.year}
                  type="button"
                  onClick={() => chooseYear(entry.year)}
                  aria-current={entry.year === selectedYear ? "true" : undefined}
                  className={cn(
                    "flex h-10 items-center justify-between rounded-xl px-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    entry.year === selectedYear ? "bg-app-tint text-app" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  <span className="font-heading text-[17px] font-bold tabular-nums">{entry.year}</span>
                  <span className="text-[13px] tabular-nums">{entry.events.length}</span>
                </button>
              ))}
            </nav>
          ) : null}

          <div className="min-w-0 flex-1">
            {isLoading && years.length === 0 ? (
              <YearTimelineSkeleton />
            ) : years.length === 0 ? (
              <>
                <h2 className="app-dot mb-6 font-heading text-6xl leading-none font-bold tracking-tight">{currentYear}</h2>
                <EmptyState
                  action={
                    <Button onClick={openCreate}>
                      <Flag aria-hidden />
                      Mark today
                    </Button>
                  }
                >
                  No highlights yet. Mark a day you will want to find again.
                </EmptyState>
              </>
            ) : (
              <div className="space-y-14">
                {years.map((entry, index) => (
                  <section key={entry.year} id={`year-${entry.year}`} aria-label={String(entry.year)} className="scroll-mt-5">
                    <div className="flex items-center">
                      {/* The figure picks a year; the rail does that where there is room for one. */}
                      <h2 className="mr-auto">
                        <Select value={entry.year} onValueChange={(year: number | null) => year !== null && chooseYear(year)}>
                          <SelectTrigger
                            aria-label={`${entry.year}, choose a year`}
                            className="-ml-1 rounded-xl border-none bg-transparent px-1 py-0 font-heading text-6xl leading-none max-sm:text-6xl font-bold tracking-tight hover:bg-transparent data-[size=default]:h-16 max-sm:data-[size=default]:h-16 dark:bg-transparent dark:hover:bg-transparent [&>svg]:hidden"
                          >
                            <span className="app-dot">{entry.year}</span>
                          </SelectTrigger>
                          <SelectContent>
                            {availableYears.map((year) => (
                              <SelectItem key={year} value={year}>{year}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </h2>
                      {years.length > 1 ? (
                        <div className="flex">
                          <StepButton label="Earlier year" year={years[index + 1]?.year} onStep={chooseYear}>
                            <ChevronLeft className="size-[22px]" aria-hidden />
                          </StepButton>
                          <StepButton label="Later year" year={years[index - 1]?.year} onStep={chooseYear}>
                            <ChevronRight className="size-[22px]" aria-hidden />
                          </StepButton>
                        </div>
                      ) : null}
                    </div>
                    <p className="mt-1 font-serif text-[17px] text-muted-foreground">{COUNTS[entry.events.length] ?? entry.events.length} {entry.events.length === 1 ? "day" : "days"} worth keeping</p>

                    {/* "2026-04" and so on, in the order the year had them. */}
                    {[...new Set(entry.events.map((event) => event.at.slice(0, 7)))].map((month) => (
                      <div key={month} className="mt-7">
                        <h3 className="font-heading text-[22px] leading-none font-bold text-app">{format(localDayFromKey(`${month}-01`), "MMMM")}</h3>
                        <ul className="mt-2">
                          {entry.events.filter((event) => event.at.startsWith(month)).map((event) => (
                            <HighlightItem
                              key={event.id}
                              event={event}
                              colors={tagColors(event.tagIds, allTags)}
                              onEdit={() => {
                                setEditing(event);
                                setDialogOpen(true);
                              }}
                            />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      <HighlightDialog
        open={dialogOpen}
        onOpenChange={(next) => {
          setDialogOpen(next);
          if (!next) setEditing(null);
        }}
        date={editing?.at ? localDayFromKey(editing.at) : today}
        event={editing}
      />
    </div>
  );
}

/** One highlight: its icon in a tile that carries the tag colours, what happened, and when. */
function HighlightItem({ event, colors, onEdit }: { event: Highlight; colors: string[]; onEdit: () => void }) {
  return (
    <li className="relative flex gap-3.5 py-3">
      {/* Laid under the text, so the tag pills above it can still be links. */}
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit ${event.title}`}
        className="absolute inset-y-0 -inset-x-2 rounded-2xl outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
      />
      <span className="pointer-events-none relative grid size-[46px] shrink-0 place-items-center rounded-[14px] bg-app-tint text-app">
        {event.emoji ? <SpriteIcon name={event.emoji} size={24} /> : <Flag className="size-5" aria-hidden />}
        {colors.length > 0 ? (
          <span className="absolute -right-1.5 -bottom-1.5 rounded-lg bg-background p-[3px]">
            <TagColorMark colors={colors} size={14} className="block" />
          </span>
        ) : null}
      </span>
      <div className="pointer-events-none relative min-w-0 flex-1">
        <p className="font-heading text-[19px] leading-tight font-semibold">{event.title}</p>
        <p className="mt-0.5 font-serif text-[15px] text-muted-foreground">{format(localDayFromKey(event.at), "EEE, d MMM")}</p>
        {event.note ? <p className="mt-1 text-[15px] leading-normal text-foreground/85">{event.note}</p> : null}
        <SelectedTagPills tagIds={event.tagIds} className="mt-2" />
      </div>
    </li>
  );
}

/** Steps to the next year that has anything in it; still there, but off, at either end. */
function StepButton({ label, year, onStep, children }: { label: string; year?: number; onStep: (year: number) => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={year ? String(year) : undefined}
      disabled={year === undefined}
      onClick={() => year !== undefined && onStep(year)}
      className="grid size-11 place-items-center rounded-xl text-foreground/80 outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}

/** One year: its figure, its count, and two months of highlights. */
function YearTimelineSkeleton() {
  return (
    <div>
      <Skeleton className="h-14 w-40" />
      <Skeleton className="mt-3 h-4 w-48" />
      {[2, 3].map((count) => (
        <div key={count} className="mt-7">
          <div className="flex items-center gap-3">
            <Skeleton className="h-5 w-28" />
          </div>
          <div className="mt-2">
            {Array.from({ length: count }, (_, row) => (
              <div key={row} className="flex gap-3.5 py-3">
                <Skeleton className="size-[46px] shrink-0 rounded-[14px]" />
                <div className="flex-1 space-y-2 pt-0.5">
                  <Skeleton className="h-5 w-3/5" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
