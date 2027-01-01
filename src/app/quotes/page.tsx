"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

import { AppHeader, PhoneTitleRow } from "@/components/AppHeader";
import { NewItemDialog } from "@/components/capture/NewItemDialog";
import { CollectionHeading } from "@/components/CollectionHeading";
import { DashboardQuote } from "@/components/dashboard/DashboardQuote";
import { EmptyState } from "@/components/shell/EmptyState";
import { LeavingItem, LeavingItems, PACKED_COLUMNS, PACKED_ROWS } from "@/components/motion/LeavingItems";
import { LoadMoreSentinel } from "@/components/shell/LoadMoreSentinel";
import { HeroPanel } from "@/components/shell/HeroPanel";
import { Button } from "@/components/ui/button";
import { QUOTES_DRIFT, QUOTES_HERO_HEIGHT } from "@/components/quotes/hero";
import { QuoteCard } from "@/components/quotes/QuoteCard";
import { QuotesLoadingSkeleton } from "@/components/skeletons/QuotesLoadingSkeleton";
import { useQuotesPage } from "@/hooks/use-quotes";
import { useNewItemParam } from "@/hooks/use-new-item-param";
import { getApp } from "@/lib/shared/apps";
import { cn } from "@/lib/shared/utils";

const quotesApp = getApp("quotes");
const PAGE_SIZE = 24;

export default function QuotesPage() {
  const [loadedCount, setLoadedCount] = useState(PAGE_SIZE);
  const { quotes, total, isLoading } = useQuotesPage(loadedCount);
  const [adding, setAdding] = useState(false);

  const hasMore = quotes.length < total;

  const addQuote = () => setAdding(true);

  // Command-palette "New quote" (?new=1).
  useNewItemParam(addQuote, !isLoading);

  // Show the route skeleton until the first real result lands, so there's no
  // blank gap or empty-state flash between the boot skeleton and content.
  if (isLoading) return <QuotesLoadingSkeleton />;

  return (
    <>
      <AppHeader
        app={quotesApp}
        mainAction={{ label: "New quote", onClick: addQuote }}
        phoneTitle={total === 0 ? "bar" : "none"}
      />

      <div className="skeleton-settle-in pb-[var(--mobile-bottom-fab-clearance)] sm:pb-15">
        {total === 0 ? (
          <div className="mx-auto max-w-7xl px-[var(--app-gutter-x)] pt-6">
            <EmptyState
              action={
                <Button onClick={addQuote}>
                  <Plus aria-hidden />
                  Add your first quote
                </Button>
              }
            >
              No quotes yet. Keep lines worth remembering, and one comes back on Dash each day.
            </EmptyState>
          </div>
        ) : (
          <>
            <HeroPanel app="quotes" drift={QUOTES_DRIFT} titleRow={<PhoneTitleRow app={quotesApp} />}>
              <div className={QUOTES_HERO_HEIGHT}>
                <DashboardQuote variant="hero" />
              </div>
            </HeroPanel>

            <div className="mx-auto max-w-7xl px-[var(--app-gutter-x)] pt-6 sm:pt-7.5">
              <CollectionHeading label="All quotes" count={total} className="mb-3" />

              {/* Masonry — variable-height cards pack tightly into columns, in order from left to right. content-visibility
                  keeps off-screen cards from costing layout/paint, so the DOM stays flat. */}
              <div className={cn("relative gap-x-[18px]", PACKED_COLUMNS, PACKED_ROWS)}>
                <LeavingItems>
                {quotes.map((quote, at) => (
                  <LeavingItem key={quote.id} packAt={at} className="mb-3.5 sm:mb-[18px] [content-visibility:auto] [contain-intrinsic-size:auto_180px]">
                    <QuoteCard quote={quote} />
                  </LeavingItem>
                ))}
                </LeavingItems>
              </div>

              {hasMore ? (
                <LoadMoreSentinel loaded={quotes.length} busy={isLoading} onLoadMore={() => setLoadedCount((n) => n + PAGE_SIZE)} />
              ) : total > PAGE_SIZE ? (
                <p className="py-8 text-center text-sm text-muted-foreground">All {total} quotes loaded</p>
              ) : null}
            </div>
          </>
        )}
      </div>

      <NewItemDialog target="quote" open={adding} onOpenChange={setAdding} />
    </>
  );
}
