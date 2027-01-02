import type { JSONContent } from "@tiptap/core";

import { ENTITY_REF_NODE_TYPE } from "@/lib/links/tokens";
import { DATE_TOKEN_NODE_TYPE, formatDateLabel } from "@/lib/notes/date-tokens";
import type { CalloutKind } from "@/lib/notes/editor/callout";
import { BOOKMARK_EMBED_NODE_TYPE, stowEmbeds, TASK_EMBED_NODE_TYPE } from "@/lib/notes/editor/entity-embed";
import { INK_MARKS, stowInk, type InkColor } from "@/lib/notes/editor/ink";
import { GITHUB_MARKDOWN_URL } from "@/lib/shared/links";

/** A line of the note, as its row holds it, with the lines folded under it. */
export interface StarterLine {
  type: "text" | "task";
  content: JSONContent;
  under?: StarterLine[];
}

type Item = { id: string; title: string };

const words = (text: string, ...marks: NonNullable<JSONContent["marks"]>): JSONContent => ({ type: "text", text, ...(marks.length > 0 && { marks }) });
const ink = (kind: keyof typeof INK_MARKS, color: InkColor) => ({ type: INK_MARKS[kind], attrs: { color } });
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const line = (node: JSONContent, under?: StarterLine[]): StarterLine => ({ type: "text", content: { type: "doc", content: stowEmbeds(stowInk([node])) }, under });
const text = (...content: JSONContent[]) => line(p(...content));
const heading = (title: string, under: StarterLine[]) => line({ type: "heading", attrs: { level: 2 }, content: [words(title)] }, under);
const callout = (kind: CalloutKind, ...content: JSONContent[]) => line({ type: "blockquote", attrs: { callout: kind }, content: [p(...content)] });
const todo = (checked: boolean, ...content: JSONContent[]): StarterLine => ({ type: "task", content: { type: "doc", content: [{ type: "taskLine", attrs: { checked }, content }] } });
const cells = (type: "tableHeader" | "tableCell", ...row: string[]): JSONContent => ({ type: "tableRow", content: row.map((cell) => ({ type, content: [p(words(cell))] })) });

/** The example note: one of most things a note can hold, each saying how to make it. */
export function starterNote({ task, bookmark, today }: { task: Item; bookmark: Item & { url: string }; today: Date }): StarterLine[] {
  return [
    text(words("This note is yours to play with. Press a line to change it, and press "), words("/", { type: "code" }), words(" on an empty one to add anything below.")),
    callout("tip", words("Press the dots beside a line to move it, color it or turn it into something else.")),
    heading("Words", [
      text(
        words("Make them "), words("bold", { type: "bold" }), words(", "), words("italic", { type: "italic" }), words(" or "), words("crossed out", { type: "strike" }),
        words(". Give them a "), words("color", ink("text", "orange")), words(" or a "), words("highlight", ink("highlight", "yellow")),
        words(", or "), words("a link", { type: "link", attrs: { href: GITHUB_MARKDOWN_URL } }), words("."),
      ),
      line({ type: "blockquote", content: [p(words("Start a line with > for a quote, or with # for a heading."))] }),
    ]),
    heading("Lists", [
      todo(true, words("Open this note")),
      todo(false, words("Tick this one")),
      todo(false, words("Press the arrow beside a heading to fold what is under it")),
    ]),
    heading("Links", [
      text(words("Type [[ to link anything: "), { type: ENTITY_REF_NODE_TYPE, attrs: { kind: "task", id: task.id, label: task.title } }, words(". A date works too: "), { type: DATE_TOKEN_NODE_TYPE, attrs: { date: formatDateLabel(today) } }, words(".")),
      text(words("Type /task to show a task from Tasks, and /embed to show a bookmark. Each is the same one in both places.")),
      line({ type: TASK_EMBED_NODE_TYPE, attrs: { id: task.id, label: task.title } }),
      line({ type: BOOKMARK_EMBED_NODE_TYPE, attrs: { id: bookmark.id, label: bookmark.title, url: bookmark.url } }),
    ]),
    heading("Tables, code and math", [
      line({ type: "table", content: [cells("tableHeader", "Type", "For"), cells("tableCell", "/table", "Rows and columns"), cells("tableCell", "/image", "A picture from your device"), cells("tableCell", "/query", "A list of notes that fills itself")] }),
      line({ type: "codeBlock", attrs: { language: "javascript" }, content: [words('const today = "a good day";\nconsole.log(today);')] }),
      line({ type: "mathBlock", attrs: { latex: "a^2 + b^2 = c^2" } }),
    ]),
    callout("note", words("Done with the examples? Settings, under Data, removes them all at once.")),
  ];
}
