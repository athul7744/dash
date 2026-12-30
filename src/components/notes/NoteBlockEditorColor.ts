import { Extension } from "@tiptap/core";

/**
 * Block color attribute — adds an optional `color` attribute to paragraph,
 * heading, blockquote, taskLine, and codeBlock nodes: one of `INK_COLORS`, or null.
 */
export const BlockColor = Extension.create({
  name: "blockColor",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading", "blockquote", "taskLine", "codeBlock"],
        attributes: {
          color: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-block-color") || null,
            renderHTML: (attributes) => {
              if (!attributes.color) return {};
              return { "data-block-color": attributes.color };
            },
          },
        },
      },
    ];
  },
});
