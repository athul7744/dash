import { Mark, mergeAttributes } from "@tiptap/core";
import Blockquote from "@tiptap/extension-blockquote";

import { calloutKind } from "@/lib/notes/editor/callout";
import { INK_MARKS, isInkColor, type InkKind } from "@/lib/notes/editor/ink";

function inkMark(kind: InkKind) {
  const attribute = `data-${kind === "text" ? "ink" : "highlight"}`;
  return Mark.create({
    name: INK_MARKS[kind],
    addAttributes() {
      return {
        color: {
          default: null,
          parseHTML: (element) => element.getAttribute(attribute),
          renderHTML: ({ color }) => (color ? { [attribute]: color } : {}),
        },
      };
    },
    parseHTML() {
      return [{ tag: `span[${attribute}]`, getAttrs: (element) => (isInkColor(element.getAttribute(attribute)) ? null : false) }];
    },
    renderHTML({ HTMLAttributes }) {
      return ["span", mergeAttributes(HTMLAttributes), 0];
    },
  });
}

export const TextColor = inkMark("text");
export const TextHighlight = inkMark("highlight");

/** A quote, or a callout when it has a kind. */
export const CalloutQuote = Blockquote.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      callout: {
        default: null,
        parseHTML: (element) => calloutKind(element.getAttribute("data-callout")),
        renderHTML: ({ callout }) => (callout ? { "data-callout": callout } : {}),
      },
    };
  },
});
