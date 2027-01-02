"use client";

/**
 * A link in the text doesn't open when it is pressed, since that is also how the caret
 * gets into it. A bar opens by it instead, on hover or on a tap: open, copy, edit, unlink.
 * One for the whole editor (like BlockMenuLayer).
 */

import { useEffect, useRef, useState, type RefObject } from "react";
import { getMarkRange, type Editor } from "@tiptap/core";
import { Copy, ExternalLink, Pencil, Unlink } from "lucide-react";

import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { normalizeUrl } from "@/lib/tasks/tasks";

import { LinkForm } from "./LinkForm";
import { AnchoredMenu, type MenuAnchor } from "./menu-position";

const OPEN_MS = 300;
const CLOSE_MS = 200;

type OpenLink = { from: number; to: number; url: string; text: string; anchor: MenuAnchor; editing?: boolean };

export function LinkMenuLayer({ editor, containerRef }: { editor: Editor | null; containerRef: RefObject<HTMLElement | null> }) {
  const [link, setLink] = useState<OpenLink | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { toast } = useToast();
  const isOpen = link !== null;
  const isEditing = Boolean(link?.editing);
  // One timer for both: coming back to the link before the bar has closed keeps it.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const later = (ms: number, action: () => void) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(action, ms);
  };

  useEffect(() => {
    if (!editor) return;
    const { view } = editor;
    let isTouch = false;
    let hovered: HTMLElement | null = null;

    /** The link at a target. A card is a link too, but it has a menu of its own. */
    const linkAt = (target: EventTarget | null) => {
      const anchor = target instanceof Element ? target.closest<HTMLElement>("a[href]") : null;
      return anchor && view.dom.contains(anchor) && !anchor.closest('[contenteditable="false"]:not(.ProseMirror)') ? anchor : null;
    };
    const open = (element: HTMLElement) => {
      const { doc, schema } = view.state;
      const range = getMarkRange(doc.resolve(view.posAtDOM(element, 0)), schema.marks.link);
      if (!range) return;
      const mark = doc.nodeAt(range.from)?.marks.find((one) => one.type === schema.marks.link);
      // A link over two lines is two boxes; the bar goes by the first.
      const box = element.getClientRects()[0] ?? element.getBoundingClientRect();
      const origin = containerRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
      setLink({
        ...range,
        url: String(mark?.attrs.href ?? ""),
        text: doc.textBetween(range.from, range.to),
        anchor: { left: box.left - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top },
      });
    };

    const onPointerDown = (event: PointerEvent) => {
      isTouch = event.pointerType === "touch";
    };
    const onMouseDown = (event: MouseEvent) => {
      // A tap on a link asks for its bar, not for the keyboard. While writing, it moves the caret too.
      if (isTouch && !view.hasFocus() && linkAt(event.target)) event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      const at = linkAt(event.target);
      if (!at) return;
      event.preventDefault();
      if (isTouch) open(at);
    };
    const onOver = (event: MouseEvent) => {
      const at = isTouch ? null : linkAt(event.target);
      if (!at) return;
      later(at === hovered ? 0 : OPEN_MS, () => {
        hovered = at;
        // Words just selected have their own bar (TextToolbarLayer), which the pointer may be crossing a link to reach.
        if (containerRef.current?.querySelector('[role="toolbar"]')) return;
        // An open form is being typed in: passing over another link must not take it away.
        if (!menuRef.current?.querySelector("form")) open(at);
      });
    };
    const onOut = (event: MouseEvent) => {
      if (isTouch || !linkAt(event.target)) return;
      later(CLOSE_MS, () => {
        hovered = null;
        setLink((held) => (held?.editing ? held : null));
      });
    };

    view.dom.addEventListener("pointerdown", onPointerDown, true);
    // Before ProseMirror's own, which leaves a prevented press alone.
    view.dom.addEventListener("mousedown", onMouseDown, true);
    view.dom.addEventListener("click", onClick);
    view.dom.addEventListener("mouseover", onOver);
    view.dom.addEventListener("mouseout", onOut);
    return () => {
      clearTimeout(timer.current);
      view.dom.removeEventListener("pointerdown", onPointerDown, true);
      view.dom.removeEventListener("mousedown", onMouseDown, true);
      view.dom.removeEventListener("click", onClick);
      view.dom.removeEventListener("mouseover", onOver);
      view.dom.removeEventListener("mouseout", onOut);
    };
  }, [editor, containerRef]);

  useEffect(() => {
    if (!editor || !isOpen) return;
    const shut = () => setLink(null);
    const onPress = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) shut();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") shut();
    };
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKey);
    // Any change to the text can move the link: the place the bar holds is no longer it.
    editor.on("update", shut);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onKey);
      editor.off("update", shut);
    };
  }, [editor, isOpen]);

  if (!editor || !link) return null;

  const { from, to, url } = link;
  const type = editor.schema.marks.link;

  return (
    <AnchoredMenu
      innerRef={menuRef}
      anchor={link.anchor}
      containerRef={containerRef}
      data-link-menu="true"
      className={isEditing ? "z-50 w-80 p-2.5" : "z-50 flex w-max items-center p-1"}
      onMouseEnter={() => clearTimeout(timer.current)}
      onMouseLeave={() => {
        if (!isEditing) later(CLOSE_MS, () => setLink(null));
      }}
    >
      {isEditing ? (
        <LinkForm
          link={link}
          textName="Text"
          canSave={Boolean}
          onCancel={() => setLink(null)}
          onSave={(next) => {
            const text = next.text || next.url;
            editor.view.dispatch(editor.state.tr.insertText(text, from, to).addMark(from, from + text.length, type.create({ href: normalizeUrl(next.url) })));
            setLink(null);
          }}
        />
      ) : (
        <>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            title="Open in browser"
            onClick={() => setLink(null)}
            className="flex h-11 min-w-0 items-center gap-2 rounded-full px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:h-8"
          >
            <ExternalLink className="size-4 shrink-0 text-app" aria-hidden />
            <span className="max-w-40 truncate">{url.replace(/^\w+:\/*(www\.)?/, "").replace(/\/$/, "")}</span>
          </a>
          <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />
          <Button
            variant="ghost"
            size="icon"
            className={TOOL}
            aria-label="Copy link"
            title="Copy link"
            onClick={() => {
              setLink(null);
              void copyLink(url, toast);
            }}
          >
            <Copy aria-hidden />
          </Button>
          {editor.isEditable ? (
            <>
              <Button variant="ghost" size="icon" className={TOOL} aria-label="Edit link" title="Edit link" onClick={() => setLink({ ...link, editing: true })}>
                <Pencil aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className={TOOL}
                aria-label="Remove link"
                title="Remove link"
                onClick={() => {
                  editor.view.dispatch(editor.state.tr.removeMark(from, to, type));
                  setLink(null);
                }}
              >
                <Unlink aria-hidden />
              </Button>
            </>
          ) : null}
        </>
      )}
    </AnchoredMenu>
  );
}

const TOOL = "text-muted-foreground sm:size-8";

/** Also the link card's. */
export async function copyLink(url: string, toast: ReturnType<typeof useToast>["toast"]) {
  try {
    await navigator.clipboard.writeText(url);
    toast({ message: "Link copied" });
  } catch {
    toast({ message: "Couldn't copy the link", kind: "failed" });
  }
}
