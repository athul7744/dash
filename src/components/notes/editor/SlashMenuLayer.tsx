"use client";

/**
 * Shared slash-command menu for the single-document editor. Watches the caret;
 * when a `/query` is typed, at a line's start or after a space, it opens a menu
 * anchored to the caret, with keyboard nav (↑/↓/Enter/Tab/Esc) intercepted ahead of ProseMirror
 * via a capture-phase listener. One instance per editor (like BlockMenuLayer).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";

import {
  createDateDocument,
  embedCommand,
  getFilteredSlashCommands,
  getGroupedSlashCommands,
  type SlashCommand,
  type SlashScope,
} from "@/components/notes/NoteBlockEditorSlash";
import { bookmarkForNote } from "@/lib/bookmarks/fetch-metadata";
import { BOOKMARK_EMBED_NODE_TYPE, TASK_EMBED_NODE_TYPE, type EntityEmbedAttrs, type EntityEmbedNodeType } from "@/lib/notes/editor/entity-embed";
import { fileKeeperOf } from "@/lib/notes/editor/file-keeper";
import { insertImageFiles, pickImageFiles } from "@/lib/notes/editor/image-insert";
import { insertLinkEmbed } from "@/lib/notes/editor/link-embed-insert";
import { isBareUrl, pasteUrlAsLink } from "@/lib/notes/editor/markdown-paste";
import { applySlashCommand, getSlashContext, type SlashContext } from "@/lib/notes/editor/slash-single";
import { useToast } from "@/components/toast/ToastProvider";
import { Calendar } from "@/components/ui/calendar";
import { logger } from "@/lib/shared/logger";
import { createTask } from "@/lib/tasks/create-task";

import { AnchoredMenu, EDITOR_MENU_HEADING, EDITOR_MENU_ITEM, type MenuAnchor } from "./menu-position";
import { BookmarkPrompt } from "./BookmarkPrompt";
import { TaskPrompt } from "./TaskPrompt";

export function SlashMenuLayer({
  editor,
  containerRef,
  scope = "all",
}: {
  editor: Editor | null;
  containerRef: RefObject<HTMLElement | null>;
  /** Restrict the offered commands; the journal uses "dates" (date actions only). */
  scope?: SlashScope;
}) {
  const { toast } = useToast();
  const [query, setQuery] = useState<string | null>(null);
  const [caret, setCaret] = useState<MenuAnchor | null>(null);
  const [index, setIndex] = useState(0);
  // Open when the user chooses "Pick a date…": a calendar anchored at the caret
  // that inserts the chosen date into the block the slash was typed in.
  const [datePicker, setDatePicker] = useState<{ command: SlashCommand; ctx: SlashContext; anchor: MenuAnchor } | null>(null);
  const datePickerRef = useRef<HTMLDivElement | null>(null);
  // Open when the user chooses "Link", "Bookmark" or "Task": a field anchored at
  // the caret, which puts the address in the line, or a card or a task in the note.
  const [linkPrompt, setLinkPrompt] = useState<{ command: SlashCommand; ctx: SlashContext; anchor: MenuAnchor } | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [fetchingLink, setFetchingLink] = useState(false);
  const linkPromptRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const indexRef = useRef(0);
  const prevQueryRef = useRef<string | null>(null);
  // Where the "/" is that Escape or a picker closed the menu on, so typing on
  // after it doesn't open the menu again.
  const dismissedRef = useRef<number | null>(null);
  const [inlineOnly, setInlineOnly] = useState(false);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  // Grouped commands drive the render; `flat` is the SAME list flattened in
  // section order. Keyboard nav, apply, and hover all index into `flat`, so the
  // highlighted row always matches what Enter/click actually runs (raw array
  // order and grouped order diverge — e.g. math-block is declared last but sits
  // in the "structure" group).
  const grouped = useMemo(
    () => (query === null ? [] : getGroupedSlashCommands(getFilteredSlashCommands(query, inlineOnly ? "dates" : scope))),
    [query, scope, inlineOnly],
  );
  const flat = useMemo(() => grouped.flatMap((section) => section.commands), [grouped]);

  // Keep the highlighted command visible as arrows move through the list.
  useEffect(() => {
    itemRefs.current[index]?.scrollIntoView({ block: "nearest" });
  }, [index, query]);

  const close = useCallback(() => {
    prevQueryRef.current = null;
    setQuery(null);
    setCaret(null);
  }, []);

  // Track the slash query + caret position from editor state.
  useEffect(() => {
    if (!editor) return;
    const update = ({ transaction }: { transaction: Transaction }) => {
      const ctx = getSlashContext(editor);
      if (!ctx) {
        dismissedRef.current = null;
        close();
        return;
      }
      if (ctx.from === dismissedRef.current) return;
      // Only typing opens it. The caret passing through a path must not.
      if (prevQueryRef.current === null && !transaction.docChanged) return;
      // Reset the highlight whenever the query text changes.
      if (ctx.query !== prevQueryRef.current) {
        prevQueryRef.current = ctx.query;
        setIndex(0);
      }
      setQuery(ctx.query);
      setInlineOnly(ctx.inlineOnly);
      const coords = editor.view.coordsAtPos(editor.state.selection.from);
      const origin = containerRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
      setCaret({ left: coords.left - origin.left, top: coords.top - origin.top, bottom: coords.bottom - origin.top });
    };
    editor.on("transaction", update);
    editor.on("blur", close);
    return () => {
      editor.off("transaction", update);
      editor.off("blur", close);
    };
  }, [editor, close, containerRef]);

  const apply = useCallback(
    (command: SlashCommand | undefined) => {
      if (!editor || !command) return;
      const ctx = getSlashContext(editor);
      if (!ctx) {
        close();
        return;
      }
      if (command.custom) dismissedRef.current = ctx.from;
      // "Pick a date…" opens a calendar instead of inserting immediately. The
      // slash text stays in the block (doc unchanged) so `ctx` is still valid
      // when a date is chosen.
      if (command.custom === "date-picker") {
        setDatePicker({ command, ctx, anchor: caret ?? { left: 0, top: 0, bottom: 0 } });
        close();
        return;
      }
      // "Image" opens the OS file picker. The native dialog is modal, so the
      // document can't move while it's open and `ctx` stays valid: the slash text
      // is swapped for an empty paragraph, then the stored images land at the caret.
      if (command.custom === "image-picker") {
        close();
        void pickImageFiles().then(async (files) => {
          if (files.length === 0) {
            editor.commands.focus();
            return;
          }
          if (!applySlashCommand(editor, command, ctx)) return;
          await insertImageFiles(editor.view, files, { onError: (message) => toast({ kind: "failed", message }) });
        });
        return;
      }
      // Both links ask for the address first, and a task for which one. The slash text stays put (doc
      // unchanged) so `ctx` is still valid when one is given.
      if (command.custom) {
        setLinkPrompt({ command, ctx, anchor: caret ?? { left: 0, top: 0, bottom: 0 } });
        setLinkUrl("");
        close();
        return;
      }
      applySlashCommand(editor, command, ctx);
      close();
    },
    [editor, close, caret, toast],
  );

  const submitLink = useCallback(async () => {
    if (!editor || !linkPrompt || fetchingLink) return;
    const url = linkUrl.trim();
    if (!url) return;
    if (linkPrompt.command.custom === "link") {
      if (!isBareUrl(url)) {
        toast({ kind: "failed", message: "That doesn't look like a web address." });
        return;
      }
      if (applySlashCommand(editor, linkPrompt.command, linkPrompt.ctx)) pasteUrlAsLink(editor.view, url);
      setLinkPrompt(null);
      return;
    }
    setFetchingLink(true);
    try {
      // Clear the slash text first, so the card lands where it was typed.
      if (applySlashCommand(editor, linkPrompt.command, linkPrompt.ctx)) {
        await insertLinkEmbed(editor.view, url, { onError: (message) => toast({ kind: "failed", message }) });
      }
    } finally {
      setFetchingLink(false);
      setLinkPrompt(null);
      if (!editor.isDestroyed) editor.commands.focus();
    }
  }, [editor, linkPrompt, linkUrl, fetchingLink, toast]);

  const putItem = async (type: EntityEmbedNodeType, getItem: () => EntityEmbedAttrs | Promise<EntityEmbedAttrs>) => {
    if (!editor || !linkPrompt || fetchingLink) return;
    const [thing, app] = type === TASK_EMBED_NODE_TYPE ? ["task", "Tasks"] : ["bookmark", "Bookmarks"];
    setFetchingLink(true);
    try {
      const item = await getItem();
      // The note may have closed or changed while it was made. It is in its own app either way.
      if (!applySlashCommand(editor, embedCommand(linkPrompt.command, type, item), linkPrompt.ctx) && !editor.isDestroyed) {
        toast({ kind: "failed", message: `The ${thing} is in ${app}, but couldn't be put in this note.` });
      }
      setLinkPrompt(null);
    } catch (error) {
      logger.error(`Failed to add a ${thing} to a note`, error);
      toast({ kind: "failed", message: `Couldn't add the ${thing}. Try again.` });
    } finally {
      setFetchingLink(false);
    }
  };

  const pickDate = useCallback(
    (date: Date | undefined) => {
      if (editor && datePicker && date) {
        applySlashCommand(
          editor,
          { ...datePicker.command, createContent: () => createDateDocument(date) },
          datePicker.ctx,
        );
      }
      setDatePicker(null);
      editor?.commands.focus();
    },
    [editor, datePicker],
  );

  // Dismiss the date picker on Escape or an outside click.
  useEffect(() => {
    if (!datePicker) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setDatePicker(null);
        editor?.commands.focus();
      }
    };
    const onDown = (event: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(event.target as Node)) {
        setDatePicker(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown, true);
    };
  }, [datePicker, editor]);

  // Dismiss the link prompt on Escape or an outside click, as the date picker does.
  useEffect(() => {
    if (!linkPrompt) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setLinkPrompt(null);
        editor?.commands.focus();
      }
    };
    const onDown = (event: MouseEvent) => {
      if (linkPromptRef.current && !linkPromptRef.current.contains(event.target as Node)) {
        setLinkPrompt(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown, true);
    };
  }, [linkPrompt, editor]);

  // Intercept nav keys before ProseMirror (capture phase).
  useEffect(() => {
    if (query === null) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dismissedRef.current = editor ? (getSlashContext(editor)?.from ?? null) : null;
        close();
        return;
      }
      if (flat.length === 0) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        setIndex((i) => (i + 1) % flat.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        setIndex((i) => (i - 1 + flat.length) % flat.length);
      } else if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
        apply(flat[indexRef.current]);
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [query, close, apply, flat, editor]);

  if (datePicker) {
    return (
      <AnchoredMenu innerRef={datePickerRef} anchor={datePicker.anchor} containerRef={containerRef} data-slash-date-picker="true" className="z-50">
        <Calendar mode="single" autoFocus onSelect={pickDate} />
      </AnchoredMenu>
    );
  }

  if (linkPrompt?.command.custom === "task") {
    return (
      <AnchoredMenu innerRef={linkPromptRef} anchor={linkPrompt.anchor} containerRef={containerRef} data-slash-task-prompt="true" data-app="tasks" className="z-50 w-80 p-2">
        <TaskPrompt
          busy={fetchingLink}
          onCreate={(title) => void putItem(TASK_EMBED_NODE_TYPE, async () => ({ id: await createTask({ title }), label: title }))}
          onPick={({ id, title }) => void putItem(TASK_EMBED_NODE_TYPE, () => ({ id, label: title }))}
        />
      </AnchoredMenu>
    );
  }

  // Bookmarks aren't encrypted, so a locked note keeps a card of its own.
  const isLocked = Boolean(editor && fileKeeperOf(editor.state).tidies);
  if (linkPrompt?.command.custom === "link-embed" && !isLocked) {
    return (
      <AnchoredMenu innerRef={linkPromptRef} anchor={linkPrompt.anchor} containerRef={containerRef} data-slash-bookmark-prompt="true" data-app="bookmarks" className="z-50 w-80 p-2">
        <BookmarkPrompt
          busy={fetchingLink}
          onCreate={(url) =>
            void putItem(BOOKMARK_EMBED_NODE_TYPE, async () => {
              const { title, ...bookmark } = await bookmarkForNote(url);
              return { ...bookmark, label: title };
            })
          }
          onPick={({ id, title, url }) => void putItem(BOOKMARK_EMBED_NODE_TYPE, () => ({ id, label: title, url }))}
        />
      </AnchoredMenu>
    );
  }

  if (linkPrompt) {
    return (
      <AnchoredMenu innerRef={linkPromptRef} anchor={linkPrompt.anchor} containerRef={containerRef} data-slash-link-prompt="true" className="z-50 w-80 p-2">
        <form
          // Its own check says what is wrong, and lets "example.com" through for a link.
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submitLink();
          }}
          className="flex items-center gap-1.5"
        >
          <input
            autoFocus
            type="url"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            placeholder="https://…"
            disabled={fetchingLink}
            aria-label={linkPrompt.command.custom === "link" ? "Web address to link to" : "Web address to preview"}
            className="h-11 min-w-0 flex-1 rounded-full border border-input bg-field px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:h-9 sm:text-sm"
          />
          <button
            type="submit"
            disabled={fetchingLink || !linkUrl.trim()}
            className="h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-app outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-9"
          >
            {fetchingLink ? "Adding…" : "Add"}
          </button>
        </form>
        {linkPrompt.command.custom === "link" ? null : <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">This note is locked, so the link stays in it and isn’t added to Bookmarks.</p>}
      </AnchoredMenu>
    );
  }

  if (query === null || !caret) return null;

  let flatIndex = -1;
  return (
    <AnchoredMenu
      anchor={caret}
      containerRef={containerRef}
      data-slash-menu="true"
      maxHeight={320}
      className="z-50 w-64 [scrollbar-width:none]"
    >
      {grouped.length === 0 ? (
        <div className="px-2 py-3 text-center text-sm text-muted-foreground">
          {scope === "dates" ? "No dates found." : "No blocks found."}
        </div>
      ) : (
        grouped.map((section) => (
          <div key={section.id} className="mb-1 last:mb-0">
            <div className={EDITOR_MENU_HEADING}>
              {section.title}
            </div>
            {section.commands.map((command) => {
              flatIndex += 1;
              const active = flatIndex === index;
              const Icon = command.icon;
              const itemIndex = flatIndex;
              return (
                <button
                  key={command.id}
                  type="button"
                  title={command.description}
                  ref={(element) => {
                    itemRefs.current[itemIndex] = element;
                  }}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setIndex(itemIndex)}
                  onClick={() => apply(command)}
                  className={`${EDITOR_MENU_ITEM} ${active ? "bg-accent" : ""}`}
                >
                  {command.section === "color" ? (
                    command.id === "color-none" ? (
                      <span className="size-4 shrink-0 rounded-full border border-dashed border-muted-foreground/60" />
                    ) : (
                      <span data-ink={command.id.replace("color-", "")} className="size-4 shrink-0 rounded-full bg-(--ink)" />
                    )
                  ) : (
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium">{command.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{command.shortcut}</span>
                </button>
              );
            })}
          </div>
        ))
      )}
    </AnchoredMenu>
  );
}
