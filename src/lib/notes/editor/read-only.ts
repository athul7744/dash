/**
 * A read-only note takes no edits. `editable: false` stops typing, pasting and dropping, but
 * a menu, a card's own form or an undo writes past it, so every edit is refused here too.
 * Ids being filled in and changes from another device still arrive.
 */

import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

import { STAMP_META } from "@/lib/notes/editor/block-id-plugin";

export const ReadOnlyGuard = Extension.create({
  name: "noteReadOnly",

  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        filterTransaction: (tr) =>
          !tr.docChanged || editor.isEditable || tr.getMeta("addToHistory") === false || Boolean(tr.getMeta(STAMP_META)),
      }),
    ];
  },
});
