"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";

import { findStateOf, setFindQuery, stepFind } from "@/lib/notes/editor/find";

const STEP = "grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35 sm:size-8";

/** Find in this note, over the top of the text. `asked` counts the times it was called for, to take the focus again. */
export function NoteFindBar({ editor, asked, onClose }: { editor: Editor; asked: number; onClose: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(() => {
    // Words selected in the text are what is being looked for.
    const { from, to, $from, $to } = editor.state.selection;
    return editor.isFocused && $from.sameParent($to) ? editor.state.doc.textBetween(from, to).trim() : "";
  });
  const [found, setFound] = useState({ count: 0, index: -1 });

  useEffect(() => {
    const sync = () => {
      const { matches, index } = findStateOf(editor.view);
      setFound((now) => (now.count === matches.length && now.index === index ? now : { count: matches.length, index }));
    };
    editor.on("transaction", sync);
    return () => {
      editor.off("transaction", sync);
      if (!editor.isDestroyed) setFindQuery(editor.view, "");
    };
  }, [editor]);

  useEffect(() => setFindQuery(editor.view, query), [editor, query]);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [asked]);

  const close = useCallback(() => {
    // On a desk the caret goes to what was found. On a phone that would raise the keyboard again.
    const { matches, index } = findStateOf(editor.view);
    const match = matches[index];
    if (match && !match.node && editor.isEditable && window.matchMedia("(min-width: 640px)").matches) {
      editor.chain().setTextSelection({ from: match.from, to: match.to }).focus(null, { scrollIntoView: false }).run();
    }
    onClose();
  }, [editor, onClose]);

  const nothing = query.trim() !== "" && found.count === 0;

  return (
    <div className="sticky top-0 z-20 h-0">
      <div
        role="search"
        aria-label="Find in this note"
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          close();
        }}
        className="absolute top-2 right-2 left-2 flex h-[52px] items-center gap-0.5 rounded-full border border-border bg-popover pr-1.5 pl-4 shadow-lg sm:left-auto sm:h-11 sm:w-[380px]"
      >
        <Search className="mr-2 size-[18px] shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            stepFind(editor.view, event.shiftKey ? -1 : 1);
          }}
          enterKeyHint="search"
          placeholder="Find in this note"
          aria-label="Find in this note"
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
        />
        <span role="status" className="shrink-0 px-1 text-[13px] text-muted-foreground tabular-nums">
          {nothing ? "None" : found.count > 0 ? `${found.index + 1} of ${found.count}` : ""}
        </span>
        <button type="button" aria-label="Previous match" title="Previous match" disabled={found.count === 0} onClick={() => stepFind(editor.view, -1)} className={STEP}>
          <ChevronUp className="size-5" aria-hidden />
        </button>
        <button type="button" aria-label="Next match" title="Next match" disabled={found.count === 0} onClick={() => stepFind(editor.view, 1)} className={STEP}>
          <ChevronDown className="size-5" aria-hidden />
        </button>
        <button type="button" aria-label="Close find" title="Close" onClick={close} className={STEP}>
          <X className="size-[18px]" aria-hidden />
        </button>
      </div>
    </div>
  );
}
