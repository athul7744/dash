"use client";

/**
 * Reference popup listing every markdown / keyboard shortcut the notes editor
 * recognizes while typing. Opened from the editor's three-dot menu.
 */

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Shortcut = { keys: string; label: string };
type Group = { title: string; items: Shortcut[] };

const GROUPS: Group[] = [
  {
    title: "Blocks",
    items: [
      { keys: "#  …  #####", label: "Heading 1 – 5" },
      { keys: ">", label: "Quote" },
      { keys: "/note   /tip", label: "Callout (also /important, /warning)" },
      { keys: "[]   [x]", label: "To-do, empty or done" },
      { keys: "```", label: "Code block" },
      { keys: "---", label: "Divider" },
      { keys: "$$ E=mc^2 $$", label: "Equation block" },
      { keys: "![alt](url)", label: "Image" },
    ],
  },
  {
    title: "Text",
    items: [
      { keys: "**bold**", label: "Bold" },
      { keys: "*italic*", label: "Italic" },
      { keys: "~~strike~~", label: "Strikethrough" },
      { keys: "`code`", label: "Inline code" },
      { keys: "$a^2$", label: "Inline equation" },
      { keys: "[label](url)", label: "Link" },
      { keys: "-->   <--", label: "Arrows  → ←" },
    ],
  },
  {
    title: "Links and dates",
    items: [
      { keys: "[[", label: "Link to a note or any item (opens picker)" },
      { keys: "{May 2, 2025}", label: "Date" },
    ],
  },
  {
    title: "Block color",
    items: [
      { keys: "!blue", label: "Tint the block (gray, blue, green, …)" },
      { keys: "!none", label: "Clear the block color" },
    ],
  },
  {
    title: "Menu",
    items: [
      { keys: "/", label: "Command menu: callouts, tables, queries, colors, dates" },
      { keys: "/task", label: "A task that is in Tasks too" },
    ],
  },
  {
    title: "Getting around",
    items: [
      { keys: "Ctrl Enter", label: "Add a line below this block (with Shift, above)" },
      { keys: "Ctrl F", label: "Find in this note" },
      { keys: "Ctrl .", label: "Fold or unfold this part" },
    ],
  },
];

export function MarkdownCheatsheetDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-rows-[auto_minmax(0,1fr)] max-sm:overflow-hidden max-sm:pb-0 sm:max-h-[min(85dvh,46rem)] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Markdown shortcuts</DialogTitle>
          <DialogDescription>Type these as you write.</DialogDescription>
        </DialogHeader>

        {/* Only the list scrolls, so the title and Close stay put. */}
        <div className="-mx-1 min-h-0 overflow-y-auto overscroll-contain px-1">
          <div className="gap-x-8 sm:columns-2">
            {GROUPS.map((group) => (
              <section key={group.title} className="mb-5 break-inside-avoid">
                <h3 className="mb-1.5 font-heading text-[17px] leading-tight font-bold">{group.title}</h3>
                <ul>
                  {group.items.map((item) => (
                    <li key={item.label} className="flex min-h-9 items-center justify-between gap-3 border-b border-border py-1.5 text-sm last:border-b-0">
                      <span className="min-w-0">{item.label}</span>
                      <kbd className="shrink-0 rounded-[7px] bg-muted px-2 py-0.5 font-mono text-xs leading-4 text-foreground/85">{item.keys}</kbd>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
