"use client";

import { useEffect, useRef, type KeyboardEventHandler, type ReactNode, type Ref } from "react";
import { Command as CommandPrimitive } from "cmdk";
import { Search } from "lucide-react";

import { Drift } from "@/components/shell/Drift";
import { Command, CommandList } from "@/components/ui/command";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/shared/utils";

interface KindFilter {
  kind: string;
  appId: string;
  label: string;
}

/** One "only show" pill, filled with its app's accent while it is on. */
function KindPill({ filter, active, onToggle }: { filter: KindFilter; active: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);

  // Typing `kind:` can turn on a pill that is scrolled out of sight on a phone.
  useEffect(() => {
    if (active) ref.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [active]);

  return (
    <button
      ref={ref}
      type="button"
      data-app={filter.appId}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onToggle}
      className={cn(
        "relative h-[38px] shrink-0 rounded-full px-[15px] font-heading text-[15px] leading-none font-semibold outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-[3px] focus-visible:ring-2 focus-visible:ring-ring",
        active ? "bg-app text-on-app" : "bg-muted text-muted-foreground hover:text-foreground",
      )}
    >
      {filter.label}
    </button>
  );
}

/**
 * The search screen's frame: field, kind pills, then whatever results it is given.
 * It fills a phone and floats as a popup from `sm` up. The colours drift behind
 * the field only, and fade out before the list.
 */
export function SearchSurface({
  open,
  onOpenChange,
  query,
  onQueryChange,
  inputRef,
  onInputKeyDown,
  inputPrefix,
  filters,
  activeKind,
  onToggleKind,
  highlighted,
  onHighlight,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The free text only: filters show as pills and chips. */
  query: string;
  onQueryChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  onInputKeyDown?: KeyboardEventHandler<HTMLInputElement>;
  /** Drawn inside the field before the text, such as a tag chip. */
  inputPrefix?: ReactNode;
  filters: readonly KindFilter[];
  activeKind: string | null;
  onToggleKind: (kind: string) => void;
  /** The value of the row Enter will run. */
  highlighted: string;
  onHighlight: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-app="home"
        sheet={false}
        showCloseButton={false}
        className="flex flex-col gap-0 overflow-hidden p-0 max-sm:inset-0 max-sm:max-w-none max-sm:translate-0 max-sm:rounded-none max-sm:bg-background max-sm:pb-[var(--keyboard-inset,0px)] max-sm:ring-0 sm:top-[10dvh] sm:h-[min(78dvh,44rem)] sm:max-w-[min(44rem,calc(100%-3rem))] sm:translate-y-0"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">Search everything and jump to any app.</DialogDescription>
        <Drift
          colors={["#4a64b5", "#2b8372", "#b23a48"]}
          strength={0.32}
          className="bottom-auto h-64 [mask-image:linear-gradient(to_bottom,#000_40%,transparent)]"
        />
        <Command
          shouldFilter={false}
          value={highlighted}
          onValueChange={onHighlight}
          className="relative min-h-0 flex-1 rounded-none! bg-transparent p-0"
        >
          <div className="shrink-0 px-4 pt-[calc(env(safe-area-inset-top,0px)+12px)] pb-3 sm:px-5 sm:pt-5">
            <div className="flex items-center gap-1">
              <label className="flex h-[54px] min-w-0 flex-1 items-center gap-3 rounded-full border border-app bg-field px-[18px]">
                <Search className="size-[19px] shrink-0 text-muted-foreground" aria-hidden />
                {inputPrefix}
                <CommandPrimitive.Input
                  ref={inputRef}
                  value={query}
                  onValueChange={onQueryChange}
                  onKeyDown={onInputKeyDown}
                  aria-label="Search everything"
                  placeholder="Search everything"
                  className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-foreground outline-none placeholder:text-muted-foreground"
                />
              </label>
              <DialogClose className="h-11 rounded-full pr-1 pl-3 font-heading text-base leading-none font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden">
                Close
              </DialogClose>
            </div>
            <div role="group" aria-label="Only show" className="-mx-4 mt-3.5 flex gap-2 overflow-x-auto px-4 py-0.5 sm:-mx-5 sm:px-5">
              {filters.map((filter) => (
                <KindPill
                  key={filter.kind}
                  filter={filter}
                  active={filter.kind === activeKind}
                  onToggle={() => onToggleKind(filter.kind)}
                />
              ))}
            </div>
          </div>
          <CommandList className="max-h-none min-h-0 flex-1 overscroll-contain px-2 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:px-3 sm:pb-3">
            {children}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
