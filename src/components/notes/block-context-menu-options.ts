export type BlockContextMenuTextStyle = "paragraph" | "heading-1" | "heading-2" | "heading-3" | "heading-4" | "heading-5";

export type BlockContextMenuActionId = "add-above" | "add-below" | "move-up" | "move-down" | "indent" | "outdent" | "style" | "delete";

/** What a line of text can be turned into, in the order the menu shows them. */
export const TEXT_STYLES: { id: BlockContextMenuTextStyle; label: string }[] = [
  { id: "paragraph", label: "Text" },
  { id: "heading-1", label: "Heading 1" },
  { id: "heading-2", label: "Heading 2" },
  { id: "heading-3", label: "Heading 3" },
  { id: "heading-4", label: "Heading 4" },
  { id: "heading-5", label: "Heading 5" },
];

type MoveOption = { id: BlockContextMenuActionId; label: string; disabled: boolean };

/** The four moves. One that can't be made stays in its place, greyed, so the others don't shift about. */
export function getMoveOptions({ canMoveUp = false, canMoveDown = false, canIndent = false, canOutdent = false }): MoveOption[] {
  return [
    { id: "move-up", label: "Move up", disabled: !canMoveUp },
    { id: "move-down", label: "Move down", disabled: !canMoveDown },
    { id: "indent", label: "Indent", disabled: !canIndent },
    { id: "outdent", label: "Outdent", disabled: !canOutdent },
  ];
}
