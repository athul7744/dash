"use client";

/**
 * What can be done to words selected with the mouse, in a bar over them. A finger
 * gets the phone's own selection menu, and the tools above the keyboard.
 * One for the whole editor (like BlockMenuLayer).
 */

import { useEffect, useRef, useState, type RefObject } from "react";
import { posToDOMRect, type Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { AtSign, Bold, Code, Italic, Link2, ListChecks, RemoveFormatting, Strikethrough } from "lucide-react";

import { TEXT_STYLE_ICONS } from "@/components/notes/BlockContextMenu";
import { TEXT_STYLES } from "@/components/notes/block-context-menu-options";
import { keepFocus, TextColorButton } from "@/components/notes/page/TextColorButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clearFormatting, inkAt, setInk, setTextStyle, startLink, toggleChecklist } from "@/lib/notes/editor/note-tools";
import { normalizeUrl } from "@/lib/tasks/tasks";

import { AnchoredMenu, type MenuAnchor } from "./menu-position";

/** Long enough for a double click to become a triple one. */
const OPEN_MS = 150;

const TOOL =
  "grid size-9 place-items-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-app-tint aria-pressed:text-app [&_svg]:size-[18px]";

const MARKS = [
  { name: "bold", label: "Bold", keys: "Ctrl+B", Icon: Bold },
  { name: "italic", label: "Italic", keys: "Ctrl+I", Icon: Italic },
  { name: "strike", label: "Strikethrough", keys: "Ctrl+Shift+S", Icon: Strikethrough },
  { name: "code", label: "Code", keys: "Ctrl+E", Icon: Code },
];

/** Where the selected words are, in the container. Null when there are none to format. */
function selectedWords(editor: Editor, container: HTMLElement | null): MenuAnchor | null {
  const { selection, doc } = editor.state;
  const { from, to, $from } = selection;
  if (!editor.isEditable || !(selection instanceof TextSelection) || $from.parent.type.spec.code || !doc.textBetween(from, to).trim()) return null;
  const box = posToDOMRect(editor.view, from, to);
  const origin = container?.getBoundingClientRect() ?? { left: 0, top: 0 };
  return { left: box.left - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top };
}

export function TextToolbarLayer({ editor, containerRef }: { editor: Editor | null; containerRef: RefObject<HTMLElement | null> }) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [linking, setLinking] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isOpen = anchor !== null;

  useEffect(() => {
    if (!editor) return;
    const { dom } = editor.view;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let selecting = false;

    const onDown = (event: PointerEvent) => {
      clearTimeout(timer);
      const target = event.target as Element;
      // The color menu is drawn outside the bar.
      if (menuRef.current?.contains(target) || target.closest('[data-slot="popover-content"]')) return;
      setAnchor(null);
      setLinking(false);
      selecting = event.pointerType !== "touch" && event.button === 0 && dom.contains(target);
    };
    // A selection may end with the pointer outside the text.
    const onUp = () => {
      if (!selecting) return;
      selecting = false;
      timer = setTimeout(() => setAnchor(selectedWords(editor, containerRef.current)), OPEN_MS);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp);
    };
  }, [editor, containerRef]);

  useEffect(() => {
    if (!editor || !isOpen) return;
    const shut = () => {
      setAnchor(null);
      setLinking(false);
    };
    // Keeps the pressed buttons right, and closes it once the words are typed over.
    const follow = () => {
      const next = selectedWords(editor, containerRef.current);
      if (next) setAnchor(next);
      else shut();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") shut();
    };
    editor.on("transaction", follow);
    window.addEventListener("keydown", onKey);
    return () => {
      editor.off("transaction", follow);
      window.removeEventListener("keydown", onKey);
    };
  }, [editor, isOpen, containerRef]);

  if (!editor || !anchor) return null;

  const href: unknown = editor.getAttributes("link").href;
  return (
    <AnchoredMenu innerRef={menuRef} anchor={anchor} containerRef={containerRef} prefer="above" mayCover role="toolbar" aria-label="Format text" className="z-50 w-max p-1" {...(linking ? {} : keepFocus)}>
      {linking ? (
        <form
          noValidate
          className="flex w-80 max-w-full items-center gap-1.5 font-sans"
          onSubmit={(event) => {
            event.preventDefault();
            const url = normalizeUrl(String(new FormData(event.currentTarget).get("url")));
            setLinking(false);
            if (url) editor.chain().focus().setLink({ href: url }).run();
            else editor.chain().focus().unsetLink().run();
          }}
        >
          <Input autoFocus name="url" inputMode="url" defaultValue={typeof href === "string" ? href : ""} onFocus={(event) => event.target.select()} placeholder="https://…" aria-label="Web address" className="h-9 min-w-0 flex-1 text-sm" />
          <Button type="submit">Save</Button>
        </form>
      ) : (
        <div className="grid grid-cols-8">
          {MARKS.map(({ name, label, keys, Icon }) => (
            <button key={name} type="button" aria-label={label} title={`${label} (${keys})`} aria-pressed={editor.isActive(name)} onClick={() => editor.chain().focus().toggleMark(name).run()} className={TOOL}>
              <Icon aria-hidden />
            </button>
          ))}
          <TextColorButton disabled={false} side="top" className={TOOL} iconClassName="" getInk={() => inkAt(editor)} onInk={(kind, color) => setInk(editor, true, kind, color)} />
          <button type="button" aria-label="Link to a web page" title="Link to a web page" aria-pressed={Boolean(href)} onClick={() => setLinking(true)} className={TOOL}>
            <Link2 aria-hidden />
          </button>
          <button type="button" aria-label="Link to an item" title="Link to a note, task or other item ([[)" onClick={() => startLink(editor, true)} className={TOOL}>
            <AtSign aria-hidden />
          </button>
          <button type="button" aria-label="Clear formatting" title="Clear formatting" onClick={() => clearFormatting(editor)} className={TOOL}>
            <RemoveFormatting aria-hidden />
          </button>
          {TEXT_STYLES.map(({ id, label }) => {
            const Icon = TEXT_STYLE_ICONS[id];
            const level = id === "paragraph" ? null : Number(id.slice(-1));
            return (
              <button key={id} type="button" aria-label={label} title={label} aria-pressed={level ? editor.isActive("heading", { level }) : editor.isActive("paragraph")} onClick={() => setTextStyle(editor, level)} className={TOOL}>
                <Icon aria-hidden />
              </button>
            );
          })}
          <button type="button" aria-label="Checkbox" title="Checkbox" aria-pressed={editor.isActive("taskLine")} onClick={() => toggleChecklist(editor, true)} className={TOOL}>
            <ListChecks aria-hidden />
          </button>
        </div>
      )}
    </AnchoredMenu>
  );
}
