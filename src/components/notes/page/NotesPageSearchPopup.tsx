"use client";

import type { RefObject } from "react";
import { Plus } from "lucide-react";

import { LockMark } from "@/components/notes/locked/LockMark";
import { CommandEmpty, CommandGroup, CommandItem, CommandShortcut } from "@/components/ui/command";
import { SearchPopup } from "@/components/ui/search-popup";

import type { NormalizedNotePage } from "./types";
import { PageIcon } from "./ui";

/**
 * Finds a note, or starts one. Asked to find, it lists notes and offers to create
 * what was typed when nothing has that title. Asked for a new note, creating leads,
 * so Enter makes the note, and similar titles follow only once something is typed.
 */
export function NotesPageSearchPopup({
  purpose,
  open,
  query,
  titleToCreate,
  filteredPages,
  canCreatePage,
  isCreatingPage,
  anchorRef,
  onOpenChange,
  onQueryChange,
  onSelectPage,
  onCreatePage,
  onCreateUntitled,
}: {
  purpose: "find" | "new";
  open: boolean;
  query: string;
  titleToCreate: string;
  filteredPages: NormalizedNotePage[];
  canCreatePage: boolean;
  isCreatingPage: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  onQueryChange: (query: string) => void;
  onSelectPage: (pageId: string) => void;
  onCreatePage: (title: string) => void | Promise<void>;
  onCreateUntitled: () => void | Promise<void>;
}) {
  const isNew = purpose === "new";
  const pages = isNew && !titleToCreate ? [] : filteredPages;

  const createGroup = isNew && !titleToCreate ? (
    <CommandGroup>
      <CommandItem value="create-untitled" onSelect={() => void onCreateUntitled()} className="rounded-xl px-3 py-2">
        <Plus className="h-4 w-4 text-muted-foreground" />
        <span className="flex-1">Start without a title</span>
        <CommandShortcut>{isCreatingPage ? "…" : "Enter"}</CommandShortcut>
      </CommandItem>
    </CommandGroup>
  ) : canCreatePage ? (
    <CommandGroup>
      <CommandItem value={`create:${titleToCreate}`} onSelect={() => void onCreatePage(titleToCreate)} className="rounded-xl px-3 py-2">
        <Plus className="h-4 w-4 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">
          Create <span className="font-medium text-foreground">{titleToCreate}</span>
        </span>
        <CommandShortcut>{isCreatingPage ? "…" : "Enter"}</CommandShortcut>
      </CommandItem>
    </CommandGroup>
  ) : null;

  return (
    <SearchPopup
      open={open}
      onOpenChange={onOpenChange}
      title={isNew ? "New note" : "Find or create a note"}
      description="Search notes by title, summary, or tags."
      placeholder={isNew ? "Name the new note" : "Search notes or type a new title"}
      query={query}
      onQueryChange={onQueryChange}
      anchorRef={anchorRef}
      // The desktop's field is too narrow for a title and its summary.
      className="sm:min-w-[30rem]"
    >
      {isNew ? createGroup : null}
      {pages.length > 0 ? (
        <CommandGroup heading={isNew ? "Already here" : "Notes"}>
          {pages.map((page) => (
            <CommandItem
              key={page.id}
              value={page.id}
              onSelect={() => onSelectPage(page.id)}
              className="items-start gap-3 rounded-xl px-3 py-2"
            >
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent text-muted-foreground">
                <PageIcon emoji={page.emoji} className="h-4 w-4 text-base leading-none" fallbackClassName="text-current" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-foreground">{page.title || "Untitled note"}<LockMark page={page} /></div>
                {page.summary ? <div className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted-foreground">{page.summary}</div> : null}
              </div>
            </CommandItem>
          ))}
        </CommandGroup>
      ) : !createGroup ? (
        <CommandEmpty>No notes found.</CommandEmpty>
      ) : null}
      {isNew ? null : createGroup}
    </SearchPopup>
  );
}
