"use client";

import {
  createContext,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@powersync/react";
import { BookOpen, CalendarDays, ChevronDown, ChevronUp, Flag, Network, NotebookPen, Plus, Tags, Trash2, X, Zap, type LucideIcon } from "lucide-react";

import { useSearchIndexReady } from "@/hooks/use-search-index";
import { formatDateLabel, parseDayQuery } from "@/lib/notes/date-tokens";
import { systemPageKey } from "@/lib/notes/notes";
import { localDateKey } from "@/lib/tracker/day-keys";
import { useEntitiesByTag } from "@/hooks/use-entity-tags";
import { searchEntities, type SearchHit } from "@/lib/search/query";
import { toHighlightSegments } from "@/lib/search/match-query";
import {
  KIND_TOKEN_RE,
  TAG_TOKEN_RE,
  parseChips,
  reformOnInput,
  removeKind,
  removeTag,
  withKind,
  withTag,
} from "@/lib/search/filter-tokens";

import { PageIcon } from "@/components/notes/page/ui";
import { useNotesPageDerivedState } from "@/components/notes/page/useNotesPageDerivedState";
import { CommandEmpty, CommandGroup, CommandItem, CommandShortcut } from "@/components/ui/command";
import { EntityTile } from "@/components/shell/EntityTile";
import { SearchSurface } from "@/components/command/SearchSurface";
import { EntityPopup, type EntityRef } from "@/components/command/EntityPopup";
import { OPEN_ENTITY_EVENT, type OpenEntityDetail } from "@/components/links/EntityRefNode";
import { useCapture } from "@/components/capture/CaptureProvider";
import { useAllNotePagesWithPreview } from "@/hooks/use-notes";
import { useBookmarks } from "@/hooks/use-bookmarks";
import { useQuotes } from "@/hooks/use-quotes";
import { useEvents } from "@/hooks/use-events";
import { useJournalEntries } from "@/hooks/use-journal";
import type { Task } from "@/lib/powersync/AppSchema";
import { APPS, getApp } from "@/lib/shared/apps";
import { stripRefs } from "@/lib/links/tokens";
import { cn } from "@/lib/shared/utils";
import { getDueDateInfo, getLinkHost } from "@/lib/tasks/tasks";
import { getTagColorClasses, getTagDotClass } from "@/lib/tasks/colors";
import { useAllTags } from "@/hooks/use-tags";
import { preloadNote } from "@/hooks/use-notes";

type TaskRow = Task & { id: string };
const MAX_RESULTS = 8;

/** `kind:` filter options, shown as the pills under the field and as completions while typing the token. */
const KIND_OPTIONS = [
  { kind: "note", appId: "notes", label: "Notes" },
  { kind: "task", appId: "tasks", label: "Tasks" },
  { kind: "bookmark", appId: "bookmarks", label: "Bookmarks" },
  { kind: "quote", appId: "quotes", label: "Quotes" },
  { kind: "event", appId: "events", label: "Events" },
  { kind: "day", appId: "journal", label: "Journal" },
] as const;

/** The places that are not apps, as "Go to" rows. */
const PLACES: { id: string; label: string; href: string; icon: LucideIcon }[] = [
  { id: "graph", label: "Graph", href: "/graph", icon: Network },
  { id: "year", label: "Year", href: "/year", icon: Flag },
  { id: "tags", label: "Tags", href: "/tags", icon: Tags },
  { id: "trash", label: "Trash", href: "/trash", icon: Trash2 },
  { id: "guide", label: "How Dash works", href: "/guide", icon: BookOpen },
];

/** kind → app label, for the "Show all N in <App>" overflow rows. */
const KIND_LABEL: Record<string, string> = Object.fromEntries(KIND_OPTIONS.map((o) => [o.kind, o.label]));

/** Stable empty set — the collapsed state and the reset both point at this. */
const EMPTY_KINDS: Set<string> = new Set();

/** Apps that support creating a single item from the palette (tracker doesn't). */
const CREATE_APPS = ["tasks", "notes", "bookmarks", "quotes", "events"] as const;
const SINGULAR: Record<string, string> = {
  tasks: "task",
  notes: "note",
  bookmarks: "bookmark",
  quotes: "quote",
  events: "event",
};

const CommandContext = createContext<() => void>(() => {});

/** Open the global command palette from anywhere under <CommandPaletteProvider>. */
export const useCommandPalette = () => useContext(CommandContext);

/**
 * Mounts the command palette once, app-wide, and registers ⌘/Ctrl+K. Searches
 * all five entities and the journal, and runs navigation / create / capture commands. Modeled on
 * CaptureProvider; must live under it (uses useCapture) inside PowerSyncProvider.
 */
export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const openCapture = useCapture();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState("");
  const [selected, setSelected] = useState<EntityRef | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaretRef = useRef<number | null>(null);
  // Loaded early so the input chip can resolve a tag's colour.
  const { tags: allTags } = useAllTags();

  const openPalette = useCallback(() => {
    setQuery("");
    setOpen(true);
  }, []);

  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  }, []);

  // At most one kind + one tag chip; the input shows only the free terms.
  const chips = parseChips(query);
  const inputValue = chips.terms;

  const handleInputChange = (val: string) => setQuery(reformOnInput(query, val));

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Backspace") return;
    const el = e.currentTarget;
    if (el.selectionStart == null || el.selectionStart !== el.selectionEnd || el.selectionStart !== 0) return;
    // Caret at the very start → drop the nearest chip (tag first, then kind).
    if (chips.tag) {
      e.preventDefault();
      setQuery(removeTag(query));
      pendingCaretRef.current = 0;
    } else if (chips.kind) {
      e.preventDefault();
      setQuery(removeKind(query));
      pendingCaretRef.current = 0;
    }
  };

  // Restore the caret after removing a chip reshapes the input value.
  useLayoutEffect(() => {
    const pos = pendingCaretRef.current;
    if (pos == null) return;
    pendingCaretRef.current = null;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const p = Math.max(0, Math.min(pos, el.value.length));
    el.setSelectionRange(p, p);
  }, [query]);

  const tagRec = chips.tag ? allTags.find((t) => (t.name ?? "").toLowerCase() === chips.tag!.toLowerCase()) : null;

  // A kind shows as its lit pill; a tag has no pill, so it gets a chip in the field.
  const tagChip = chips.tag ? (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => setQuery(removeTag(query))}
      title={`Filtering to tag ${tagRec?.name ?? chips.tag} — click to remove`}
      className={cn(
        "inline-flex h-8 max-w-[40%] shrink-0 items-center gap-1.5 rounded-full pr-2 pl-2.5 text-[13px] font-medium",
        getTagColorClasses(tagRec?.color || "slate"),
      )}
    >
      <span className={cn("size-1.5 shrink-0 rounded-full", getTagDotClass(tagRec?.color || "slate"))} />
      <span className="truncate">{tagRec?.name ?? chips.tag}</span>
      <X className="size-3.5 shrink-0 opacity-60" aria-hidden />
    </button>
  ) : null;

  const toggleKind = (kind: string) => {
    setQuery(chips.kind === kind ? removeKind(query) : withKind(query, kind));
  };

  // Global ⌘/Ctrl+K. No typing-guard: a palette should open even mid-edit
  // (matches the previous GlobalSearch behavior, which this replaces).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openPalette();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPalette]);

  // A reference chip anywhere dispatches OPEN_ENTITY_EVENT; open its target
  // (notes and days navigate, the other four open in the shared popup).
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<OpenEntityDetail>).detail;
      if (!detail?.id) return;
      if (detail.kind === "note") {
        void preloadNote(detail.id).then(() => router.push(`/notes/${detail.id}`));
        return;
      }
      if (detail.kind === "day") {
        // The reference carries the journal page's id, since an edge endpoint has
        // to be a real row; the route wants the date that page belongs to.
        void systemPageKey(detail.id).then((key) => {
          // A day that links to itself is a dead row, not a navigation: say nothing
          // happened rather than pushing the same route and re-running the view.
          if (key && pathname !== `/day/${key}`) router.push(`/day/${key}`);
        });
        return;
      }
      setSelected({ kind: detail.kind, id: detail.id });
    };
    window.addEventListener(OPEN_ENTITY_EVENT, onOpen as EventListener);
    return () => window.removeEventListener(OPEN_ENTITY_EVENT, onOpen as EventListener);
  }, [router, pathname]);

  const navigate = useCallback(
    async (href: string) => {
      handleOpenChange(false);
      if (href.startsWith("/notes/")) await preloadNote(href.slice("/notes/".length));
      router.push(href);
    },
    [handleOpenChange, router],
  );

  const selectEntity = useCallback(
    (ref: EntityRef) => {
      handleOpenChange(false);
      setSelected(ref);
    },
    [handleOpenChange],
  );

  const runCapture = useCallback(() => {
    handleOpenChange(false);
    openCapture();
  }, [handleOpenChange, openCapture]);

  return (
    <CommandContext.Provider value={openPalette}>
      {children}

      <SearchSurface
        open={open}
        onOpenChange={handleOpenChange}
        query={inputValue}
        onQueryChange={handleInputChange}
        inputRef={inputRef}
        onInputKeyDown={onInputKeyDown}
        inputPrefix={tagChip}
        filters={KIND_OPTIONS}
        activeKind={chips.kind}
        onToggleKind={toggleKind}
        highlighted={highlighted}
        onHighlight={setHighlighted}
      >
        {open ? (
          <CommandPaletteResults
            query={query}
            highlighted={highlighted}
            onHighlight={setHighlighted}
            onSetQuery={setQuery}
            onNavigate={navigate}
            onSelectEntity={selectEntity}
            onCapture={runCapture}
          />
        ) : null}
      </SearchSurface>

      <EntityPopup item={selected} onOpenChange={(next) => { if (!next) setSelected(null); }} />
    </CommandContext.Provider>
  );
}

/** Render marked search text, wrapping matched runs in an accented highlight. */
function Highlight({ text }: { text: string }) {
  return (
    <>
      {toHighlightSegments(text).map((seg, i) =>
        seg.hit ? (
          <mark key={i} className="rounded-[3px] bg-app/20 px-0.5 text-app">
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

function AppTile({ appId, icon }: { appId: string; icon?: LucideIcon }) {
  return <EntityTile app={appId} icon={icon ?? (appId === "journal" ? NotebookPen : getApp(appId).icon)} size={38} className="rounded-[11px]" />;
}

/**
 * One row, the same shape for a command and a result: a tile that says which app
 * it belongs to, a name, and a quieter second line when there is something to say.
 */
function Row({
  value,
  onSelect,
  app,
  tile,
  title,
  titleLines = 1,
  detail,
  trailing,
}: {
  value: string;
  onSelect: () => void;
  /** Whose accent the row's matches are marked in. */
  app?: string;
  tile: ReactNode;
  title: ReactNode;
  titleLines?: 1 | 2;
  detail?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <CommandItem value={value} onSelect={onSelect} data-app={app} className="min-h-[62px] gap-3.5 rounded-[14px]! px-2 py-1.5 sm:min-h-14">
      {tile}
      <span className="min-w-0 flex-1">
        <span className={cn("font-heading text-[17px] leading-[1.3] font-bold text-foreground", titleLines === 2 ? "line-clamp-2" : "block truncate")}>
          {title}
        </span>
        {detail ? <span className="line-clamp-2 text-sm leading-snug text-muted-foreground">{detail}</span> : null}
      </span>
      {trailing}
    </CommandItem>
  );
}

const SHORTCUT = "shrink-0 text-xs tracking-normal";

/**
 * The palette body — only mounted while the palette is open, so the five
 * reactive queries stay idle otherwise. Caller filters (cmdk shouldFilter is off).
 */
function CommandPaletteResults({
  query,
  highlighted,
  onHighlight,
  onSetQuery,
  onNavigate,
  onSelectEntity,
  onCapture,
}: {
  query: string;
  highlighted: string;
  onHighlight: (value: string) => void;
  onSetQuery: (q: string) => void;
  onNavigate: (href: string) => void;
  onSelectEntity: (ref: EntityRef) => void;
  onCapture: () => void;
}) {
  const deferredQuery = useDeferredValue(query);
  const q = deferredQuery.trim().toLowerCase();

  // cmdk highlights the first row as the text changes, but these rows arrive a
  // render later, so its choice can be a row that has gone and Enter would do
  // nothing. New text starts at the top; late results keep the row you are on.
  const rowsRef = useRef<HTMLDivElement>(null);
  const highlightedQueryRef = useRef<string | null>(null);
  useEffect(() => {
    const rows = Array.from(rowsRef.current?.querySelectorAll<HTMLElement>("[cmdk-item]") ?? []);
    const kept = rows.some((row) => row.dataset.value === highlighted);
    if (kept && highlightedQueryRef.current === deferredQuery) return;
    highlightedQueryRef.current = deferredQuery;
    const first = rows[0]?.dataset.value ?? "";
    if (first !== highlighted) onHighlight(first);
  });
  const hasQuery = q.length > 0;
  const chips = useMemo(() => parseChips(deferredQuery), [deferredQuery]);

  // --- Entity data (reuses each app's existing hooks) ---
  const { data: allTasks = [] } = useQuery<TaskRow>(
    "SELECT * FROM tasks WHERE state != 'trashed' AND parent_id IS NULL ORDER BY updated_at DESC",
  );
  // This component only mounts while the palette is open, so it can afford the
  // summaries it matches on and shows as snippets.
  const { pages } = useAllNotePagesWithPreview(true);
  const { filteredSearchPages, allNormalizedPages } = useNotesPageDerivedState({
    allPages: pages,
    searchPages: pages,
    recentPages: pages,
    pageSearchQuery: chips.terms,
  });
  const { bookmarks } = useBookmarks();
  const { quotes } = useQuotes();
  const { events } = useEvents();
  const { tags: allTags } = useAllTags();

  // --- kind + tag filters (parsed as chips; combine, at most one each) ---
  const activeKind = chips.kind; // 'task' | 'note' | ... | null
  // Completion tokens show only while typing a not-yet-committed filter.
  const kindToken = !chips.kind ? deferredQuery.match(KIND_TOKEN_RE) : null;
  const tagToken = !chips.tag ? deferredQuery.match(TAG_TOKEN_RE) : null;

  const activeTag = chips.tag
    ? allTags.find((t) => (t.name ?? "").toLowerCase() === chips.tag!.toLowerCase())
    : undefined;
  const activeTagId = activeTag?.id ?? null;
  const tagEntities = useEntitiesByTag(activeTagId);
  const tagSet = useMemo(() => new Set(tagEntities.map((e) => e.entity_id)), [tagEntities]);
  // Free text, with the filters already stripped.
  const terms = chips.terms.trim().toLowerCase();
  // A lit pill and nothing typed: that app's items, newest first, to browse.
  const kindOnly = !!activeKind && !chips.tag && !terms;

  // --- Commands ---
  const matchCmd = (label: string) => !hasQuery || label.toLowerCase().includes(q);
  const actionCmds = useMemo(
    () => [{ key: "capture", label: "Quick capture", run: onCapture }].filter((c) => matchCmd(c.label)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, onCapture],
  );
  const navCmds = useMemo(
    () => APPS.filter((app) => matchCmd(`Go to ${app.name}`)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q],
  );
  const places = PLACES.filter((place) => matchCmd(place.label));
  // Every other way to a day starts from a date already on screen. Here a date
  // is *recognised*: "sep 15", "2026-09-15", "yesterday" — and "today", which is
  // just the same rule with a word for it.
  const dayCommand = useMemo(() => {
    const parsed = parseDayQuery(q) ?? (matchCmd("Today") ? new Date() : null);
    if (!parsed) return null;
    const key = localDateKey(parsed);
    return { key, label: key === localDateKey(new Date()) ? "Today" : formatDateLabel(parsed) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const createCmds = useMemo(
    () => CREATE_APPS.map((id) => getApp(id)).filter((app) => matchCmd(`New ${SINGULAR[app.id]}`)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q],
  );

  // --- FTS ranked hits (when the index is ready) ---
  const searchReady = useSearchIndexReady();
  // The tag filter takes over result selection, so skip FTS while it's active/typing.
  const useFts = searchReady && hasQuery && !kindOnly && !activeTagId && !tagToken;
  const [hits, setHits] = useState<SearchHit[]>([]);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (!useFts) {
        if (!cancelled) setHits([]);
        return;
      }
      const r = await searchEntities(deferredQuery, { limit: 250 });
      if (!cancelled) setHits(r);
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [useFts, deferredQuery]);

  // Per-kind "Show all" expansion, tagged with the query it belongs to so a new
  // query collapses everything back to MAX_RESULTS without an effect.
  const [expandState, setExpandState] = useState<{ q: string; kinds: Set<string> }>({ q: "", kinds: EMPTY_KINDS });
  const expanded = expandState.q === deferredQuery ? expandState.kinds : EMPTY_KINDS;
  const toggleExpand = (kind: string) =>
    setExpandState((prev) => {
      const kinds = new Set(prev.q === deferredQuery ? prev.kinds : []);
      if (kinds.has(kind)) kinds.delete(kind);
      else kinds.add(kind);
      return { q: deferredQuery, kinds };
    });

  // --- kind: completion (typing `kind:…`) ---
  // Selecting a kind adds/replaces the chip while preserving any active tag.
  const kindPartial = (kindToken?.[1] ?? "").toLowerCase();
  const kindOptions = kindToken
    ? KIND_OPTIONS.filter((o) => o.kind.startsWith(kindPartial) || o.label.toLowerCase().startsWith(kindPartial))
    : [];
  const applyKind = (kind: string) => onSetQuery(withKind(query, kind));
  const activeKindLabel = chips.kind ? KIND_OPTIONS.find((o) => o.kind === chips.kind)?.label ?? chips.kind : "";

  // tag: completion — matching tag names to pick while typing `tag:…`.
  const tagPartial = (tagToken?.[1] ?? "").toLowerCase();
  const tagOptions = tagToken
    ? allTags.filter((t) => (t.name ?? "").toLowerCase().startsWith(tagPartial)).slice(0, 8)
    : [];
  const applyTag = (name: string) => onSetQuery(withTag(query, name));

  const hitById = useMemo(() => new Map(hits.map((h) => [h.id, h])), [hits]);
  // Highlighted title node (falls back to plain text when not FTS / no hit).
  const hlTitle = (id: string, fallback: string) => {
    const hit = useFts ? hitById.get(id) : undefined;
    return hit ? <Highlight text={hit.title} /> : <>{fallback}</>;
  };
  const hlSnippet = (id: string) => (useFts ? hitById.get(id)?.snippet : undefined);

  // Reorder each app's loaded rows by FTS rank (keeps the rich per-kind display).
  const rankedByKind = useMemo(() => {
    const ids: Record<string, string[]> = {};
    for (const h of hits) (ids[h.kind] ??= []).push(h.id);
    return ids;
  }, [hits]);
  // Full ranked/filtered list per kind (uncapped); the render slices to
  // MAX_RESULTS unless the kind is expanded via its "Show all" row.
  const orderBy = <T extends { id: string }>(kind: string, items: T[]): T[] => {
    const byId = new Map(items.map((it) => [it.id, it]));
    return (rankedByKind[kind] ?? [])
      .map((id) => byId.get(id))
      .filter((x): x is T => Boolean(x));
  };
  const capFor = (kind: string, items: unknown[]) => (expanded.has(kind) ? items.length : MAX_RESULTS);

  // --- Entity results: tag filter → one app's items → FTS-ranked → in-JS match ---
  const wants = (kind: string) => !activeKind || activeKind === kind;
  const resultsFor = <T extends { id: string }>(kind: string, items: T[], text: (it: T) => string): T[] => {
    const matches = (it: T) => !terms || text(it).toLowerCase().includes(terms);
    if (activeTagId) return wants(kind) ? items.filter((it) => tagSet.has(it.id) && matches(it)) : [];
    if (kindOnly) return wants(kind) ? items : [];
    if (useFts) return orderBy(kind, items);
    return terms && wants(kind) ? items.filter(matches) : [];
  };
  const tasks = resultsFor("task", allTasks, (t) => t.title ?? "");
  // Without the index, a note also matches on its summary and tags.
  const notes =
    !activeTagId && !kindOnly && !useFts
      ? terms && wants("note")
        ? filteredSearchPages
        : []
      : resultsFor("note", allNormalizedPages, (p) => p.title ?? "");
  const bookmarkHits = resultsFor("bookmark", bookmarks, (b) => `${b.title} ${b.note} ${b.url} ${getLinkHost(b.url) ?? ""}`);
  // Quotes carry no tags, so a tag filter never holds one.
  const quoteHits = resultsFor("quote", quotes, (qt) => `${qt.text} ${qt.author}`);
  const eventHits = resultsFor("event", events, (e) => e.title ?? "");

  // Loaded here only to browse, or before the index is built; a ranked hit has all a row shows.
  const journalEntries = useJournalEntries(wants("day") && !activeTagId && (kindOnly || (!useFts && terms.length > 0)));
  const journal = useFts
    ? hits.flatMap((h) => (h.kind === "day" && h.dateKey ? [{ id: h.id, dateKey: h.dateKey, label: h.title, text: h.snippet ?? "" }] : []))
    : resultsFor("day", journalEntries, (entry) => `${entry.label} ${entry.text}`);

  // "Show all N in <App>" / "Show less" toggle, shown when a kind overflows the cap.
  const overflowRow = (kind: string, total: number) =>
    total > MAX_RESULTS ? (
      <CommandItem
        key={`more:${kind}`}
        value={`more:${kind}`}
        onSelect={() => toggleExpand(kind)}
        className="min-h-11 gap-3.5 rounded-[14px]! px-2 text-sm font-medium text-muted-foreground"
      >
        <span className="grid w-[38px] shrink-0 place-items-center">{expanded.has(kind) ? <ChevronUp /> : <ChevronDown />}</span>
        <span className="min-w-0 flex-1">
          {expanded.has(kind) ? "Show less" : `Show all ${total} in ${KIND_LABEL[kind]}`}
        </span>
      </CommandItem>
    ) : null;

  const nothing =
    kindOptions.length === 0 &&
    tagOptions.length === 0 &&
    actionCmds.length === 0 &&
    navCmds.length === 0 &&
    places.length === 0 &&
    !dayCommand &&
    createCmds.length === 0 &&
    tasks.length === 0 &&
    notes.length === 0 &&
    bookmarkHits.length === 0 &&
    quoteHits.length === 0 &&
    eventHits.length === 0 &&
    journal.length === 0;

  return (
    <div ref={rowsRef}>
      {nothing ? (
        <CommandEmpty className="px-6 py-14 font-serif text-lg text-muted-foreground">
          {kindOnly ? "Nothing here yet." : "Nothing matches. Try fewer letters."}
        </CommandEmpty>
      ) : null}

      {!hasQuery ? (
        <p className="flex items-center gap-1.5 px-2 pt-0.5 pb-2 text-[13px] text-muted-foreground">
          Filter with
          {["kind:", "tag:"].map((token, i) => (
            <span key={token} className="flex items-center gap-1.5">
              {i > 0 ? "or" : null}
              <button
                type="button"
                onClick={() => onSetQuery(token)}
                className="relative rounded-full bg-muted px-2.5 py-1 font-mono text-xs text-foreground outline-none transition-colors after:absolute after:-inset-x-1 after:-inset-y-2.5 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                {token}
              </button>
            </span>
          ))}
        </p>
      ) : null}

      {actionCmds.length > 0 ? (
        <CommandGroup heading="Actions">
          {actionCmds.map((c) => (
            <Row
              key={c.key}
              value={`action:${c.key}`}
              onSelect={c.run}
              tile={<AppTile appId="home" icon={Zap} />}
              title={c.label}
              trailing={<CommandShortcut className={SHORTCUT}>⌘I</CommandShortcut>}
            />
          ))}
        </CommandGroup>
      ) : null}

      {kindOnly ? <p className="px-2 pt-1 pb-1 text-[13px] text-muted-foreground">Type to search {activeKindLabel}…</p> : null}

      {tagOptions.length > 0 ? (
        <CommandGroup heading="Filter by tag">
          {tagOptions.map((t) => (
            <Row
              key={`tag:${t.id}`}
              value={`tag:${t.id}`}
              onSelect={() => applyTag(t.name ?? "")}
              tile={
                <span className="grid size-[38px] shrink-0 place-items-center rounded-[11px] bg-muted">
                  <span className={cn("size-3 rounded-full", getTagDotClass(t.color || "slate"))} />
                </span>
              }
              title={t.name}
              trailing={<CommandShortcut className={cn(SHORTCUT, "font-mono max-sm:hidden")}>tag:{t.name}</CommandShortcut>}
            />
          ))}
        </CommandGroup>
      ) : null}

      {activeTagId ? (
        <p className="px-2 pt-1 pb-1 text-[13px] text-muted-foreground">
          {activeKind ? `${activeKindLabel} tagged ` : "Everything tagged "}
          <span className="font-medium text-foreground">{activeTag?.name}</span>
          {terms ? " · narrowing" : " · type to narrow"}
        </p>
      ) : null}

      {kindOptions.length > 0 ? (
        <CommandGroup heading="Filter by kind">
          {kindOptions.map((o) => (
            <Row
              key={`kind:${o.kind}`}
              value={`kind:${o.kind}`}
              onSelect={() => applyKind(o.kind)}
              tile={<AppTile appId={o.appId} />}
              title={o.label}
              trailing={<CommandShortcut className={cn(SHORTCUT, "font-mono")}>kind:{o.kind}</CommandShortcut>}
            />
          ))}
        </CommandGroup>
      ) : null}

      {navCmds.length > 0 || places.length > 0 || dayCommand ? (
        <CommandGroup heading="Go to">
          {navCmds.map((app) => (
            <Row
              key={`nav:${app.id}`}
              value={`nav:${app.id}`}
              onSelect={() => onNavigate(app.href)}
              tile={<AppTile appId={app.id} />}
              title={app.name}
            />
          ))}
          {dayCommand ? (
            <Row
              key="nav:day"
              value="nav:day"
              onSelect={() => onNavigate(`/day/${dayCommand.key}`)}
              tile={<AppTile appId="day" icon={CalendarDays} />}
              title={dayCommand.label}
            />
          ) : null}
          {places.map((place) => (
            <Row
              key={`nav:${place.id}`}
              value={`nav:${place.id}`}
              onSelect={() => onNavigate(place.href)}
              tile={<AppTile appId={place.id} icon={place.icon} />}
              title={place.label}
            />
          ))}
        </CommandGroup>
      ) : null}

      {createCmds.length > 0 ? (
        <CommandGroup heading="Create">
          {createCmds.map((app) => (
            <Row
              key={`new:${app.id}`}
              value={`new:${app.id}`}
              onSelect={() => onNavigate(`${app.href}?new=1`)}
              tile={<AppTile appId={app.id} icon={Plus} />}
              title={`New ${SINGULAR[app.id]}`}
            />
          ))}
        </CommandGroup>
      ) : null}

      {tasks.length > 0 ? (
        <CommandGroup heading="Tasks">
          {tasks.slice(0, capFor("task", tasks)).map((task) => {
            const info = getDueDateInfo(task.due_date ? new Date(task.due_date) : undefined);
            const showDue = info.show && task.state !== "completed";
            const urgent = info.when === "overdue" || info.when === "today";
            return (
              <Row
                key={task.id}
                app="tasks"
                value={`task:${task.id}`}
                onSelect={() => onSelectEntity({ kind: "task", id: task.id })}
                tile={<AppTile appId="tasks" />}
                title={hlTitle(task.id, stripRefs(task.title || "") || "Untitled task")}
                detail={showDue && !urgent ? info.label : null}
                trailing={
                  showDue && urgent ? (
                    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs", info.bg, info.text)}>{info.label}</span>
                  ) : null
                }
              />
            );
          })}
          {overflowRow("task", tasks.length)}
        </CommandGroup>
      ) : null}

      {notes.length > 0 ? (
        <CommandGroup heading="Notes">
          {notes.slice(0, capFor("note", notes)).map((page) => {
            const snippet = hlSnippet(page.id);
            return (
              <Row
                key={page.id}
                app="notes"
                value={`note:${page.id}`}
                onSelect={() => onNavigate(`/notes/${page.id}`)}
                tile={
                  page.emoji ? (
                    <span data-app="notes" aria-hidden className="grid size-[38px] shrink-0 place-items-center rounded-[11px] bg-app/20">
                      <PageIcon emoji={page.emoji} size={20} />
                    </span>
                  ) : (
                    <AppTile appId="notes" />
                  )
                }
                title={hlTitle(page.id, page.title || "Untitled note")}
                detail={snippet ? <Highlight text={snippet} /> : page.summary}
              />
            );
          })}
          {overflowRow("note", notes.length)}
        </CommandGroup>
      ) : null}

      {bookmarkHits.length > 0 ? (
        <CommandGroup heading="Bookmarks">
          {bookmarkHits.slice(0, capFor("bookmark", bookmarkHits)).map((b) => {
            const snippet = hlSnippet(b.id);
            return (
              <Row
                key={b.id}
                app="bookmarks"
                value={`bookmark:${b.id}`}
                onSelect={() => onSelectEntity({ kind: "bookmark", id: b.id })}
                tile={<AppTile appId="bookmarks" />}
                title={hlTitle(b.id, b.title || getLinkHost(b.url) || b.url || "Untitled")}
                detail={snippet ? <Highlight text={snippet} /> : getLinkHost(b.url) || b.url}
              />
            );
          })}
          {overflowRow("bookmark", bookmarkHits.length)}
        </CommandGroup>
      ) : null}

      {quoteHits.length > 0 ? (
        <CommandGroup heading="Quotes">
          {quoteHits.slice(0, capFor("quote", quoteHits)).map((qt) => (
            <Row
              key={qt.id}
              app="quotes"
              value={`quote:${qt.id}`}
              onSelect={() => onSelectEntity({ kind: "quote", id: qt.id })}
              tile={<AppTile appId="quotes" />}
              title={hlTitle(qt.id, stripRefs(qt.text || "") || "Untitled quote")}
              titleLines={2}
              detail={qt.author}
            />
          ))}
          {overflowRow("quote", quoteHits.length)}
        </CommandGroup>
      ) : null}

      {eventHits.length > 0 ? (
        <CommandGroup heading="Events">
          {eventHits.slice(0, capFor("event", eventHits)).map((e) => (
            <Row
              key={e.id}
              app="events"
              value={`event:${e.id}`}
              onSelect={() => onSelectEntity({ kind: "event", id: e.id })}
              tile={<AppTile appId="events" />}
              title={hlTitle(e.id, stripRefs(e.title || "") || "Untitled event")}
            />
          ))}
          {overflowRow("event", eventHits.length)}
        </CommandGroup>
      ) : null}

      {journal.length > 0 ? (
        <CommandGroup heading="Journal">
          {journal.slice(0, capFor("day", journal)).map((entry) => (
            <Row
              key={entry.id}
              app="journal"
              value={`day:${entry.id}`}
              onSelect={() => onNavigate(`/day/${entry.dateKey}`)}
              tile={<AppTile appId="journal" />}
              title={entry.label}
              detail={entry.text ? <Highlight text={entry.text} /> : null}
            />
          ))}
          {overflowRow("day", journal.length)}
        </CommandGroup>
      ) : null}
    </div>
  );
}
