import { ArrowDown, ArrowUp, ChevronRight, Heading1, Heading2, Heading3, Heading4, Heading5, IndentDecrease, IndentIncrease, Paintbrush, Trash2, Type, X } from "lucide-react";

import { TEXT_STYLES, type BlockContextMenuActionId, type BlockContextMenuTextStyle, type getMoveOptions } from "@/components/notes/block-context-menu-options";
import { EDITOR_MENU_ACTION, EDITOR_MENU_DELETE, EDITOR_MENU_HEADING, EDITOR_MENU_LINE } from "@/components/notes/editor/menu-position";
import { CALLOUT_ICONS } from "@/components/notes/NoteBlockEditorSlash";
import type { BlockStyle } from "@/lib/notes/editor/block-commands";
import { CALLOUTS, CALLOUT_KINDS } from "@/lib/notes/editor/callout";
import { BLOCK_COLORS, type BlockColorKey } from "@/components/notes/NoteBlockEditorColor";

const ACTION_ICONS: Record<BlockContextMenuActionId, typeof ArrowUp> = {
  "move-up": ArrowUp,
  "move-down": ArrowDown,
  indent: IndentIncrease,
  outdent: IndentDecrease,
  style: Paintbrush,
  delete: Trash2,
};

const TEXT_STYLE_ICONS: Record<BlockContextMenuTextStyle, typeof ArrowUp> = {
  paragraph: Type,
  "heading-1": Heading1,
  "heading-2": Heading2,
  "heading-3": Heading3,
  "heading-4": Heading4,
  "heading-5": Heading5,
};

const COLOR_DOT_CLASSES: Record<BlockColorKey, string> = {
  gray: "bg-[oklch(0.7_0.01_250)]",
  brown: "bg-[oklch(0.55_0.08_50)]",
  orange: "bg-[oklch(0.7_0.15_55)]",
  yellow: "bg-[oklch(0.8_0.15_90)]",
  green: "bg-[oklch(0.65_0.15_150)]",
  blue: "bg-[oklch(0.6_0.15_240)]",
  purple: "bg-[oklch(0.6_0.15_300)]",
  pink: "bg-[oklch(0.65_0.15_345)]",
};

const CHIP = "flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-popover-foreground outline-none hover:bg-accent focus:bg-accent aria-checked:bg-accent sm:h-8";

type StyleMenuProps = {
  current: BlockStyle | null;
  /** A to-do or code can be coloured, but can't be turned into a callout. */
  canCallout: boolean;
  onSelect: (style: BlockStyle | null) => void;
};

/** How a block stands out: one of the colours, or a callout, which is a colour with an icon and a meaning. */
export function BlockStyleMenu({ current, canCallout, onSelect }: StyleMenuProps) {
  const item = (style: BlockStyle | null, checked: boolean) => ({
    type: "button" as const,
    role: "menuitemradio",
    "aria-checked": checked,
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    onClick: () => onSelect(style),
  });
  return (
    <div role="menu" aria-label="Style">
      <div className="grid w-fit grid-cols-8">
        {(Object.keys(BLOCK_COLORS) as BlockColorKey[]).map((color) => (
          <button key={color} {...item({ color }, current?.color === color)} aria-label={BLOCK_COLORS[color].label} title={BLOCK_COLORS[color].label} className="flex size-10 items-center justify-center rounded-xl outline-none hover:bg-accent focus:bg-accent aria-checked:bg-accent sm:size-8">
            <span className={`size-[18px] rounded-full ${COLOR_DOT_CLASSES[color]}`} />
          </button>
        ))}
      </div>
      <div className="flex max-w-[320px] flex-wrap items-center">
        {canCallout &&
          CALLOUT_KINDS.map((callout) => {
            const Icon = CALLOUT_ICONS[callout];
            return (
              <button key={callout} {...item({ callout }, current?.callout === callout)} className={CHIP}>
                <Icon data-callout-tone={callout} className="size-4" aria-hidden />
                {CALLOUTS[callout].label}
              </button>
            );
          })}
        <button {...item(null, current === null)} className={CHIP}>
          <X className="size-4 text-muted-foreground" aria-hidden />
          None
        </button>
      </div>
    </div>
  );
}

type MenuProps = {
  /** What the line is now, or null for a block that is not a line of text. */
  textStyle: BlockContextMenuTextStyle | null;
  style: BlockStyle | null;
  moves: ReturnType<typeof getMoveOptions>;
  onTextStyle: (style: BlockContextMenuTextStyle) => void;
  onAction: (actionId: BlockContextMenuActionId) => void;
};

/** The menu itself; the caller gives it a box and a place. */
export function BlockContextMenuContent({ textStyle, style, moves, onTextStyle, onAction }: MenuProps) {
  const entry = (id: BlockContextMenuActionId) => {
    const Icon = ACTION_ICONS[id];
    return {
      props: {
        type: "button" as const,
        role: "menuitem",
        onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
        onClick: () => onAction(id),
      },
      icon: <Icon className={id === "delete" ? undefined : "text-muted-foreground"} aria-hidden />,
    };
  };
  const [styling, deleting] = [entry("style"), entry("delete")];
  return (
    <div role="menu" aria-label="Block" className="w-[276px] max-w-full">
      {textStyle ? (
        <>
          <p className={EDITOR_MENU_HEADING}>Turn into</p>
          <div className="grid grid-cols-6">
            {TEXT_STYLES.map(({ id, label }) => {
              const Icon = TEXT_STYLE_ICONS[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={textStyle === id}
                  aria-label={label}
                  title={label}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onTextStyle(id)}
                  className="flex h-11 items-center justify-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent aria-checked:bg-app-tint aria-checked:text-app sm:h-9"
                >
                  <Icon className={id === "paragraph" ? "size-4" : "size-[18px]"} aria-hidden />
                </button>
              );
            })}
          </div>
          <div className={EDITOR_MENU_LINE} />
        </>
      ) : null}
      <button {...styling.props} className={EDITOR_MENU_ACTION}>
        {styling.icon}
        Style
        <span className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          {style?.color ? <span className={`size-3.5 rounded-full ${COLOR_DOT_CLASSES[style.color]}`} /> : null}
          {style?.callout ? CALLOUTS[style.callout].label : null}
          <ChevronRight aria-hidden />
        </span>
      </button>
      <div className={EDITOR_MENU_LINE} />
      <div className="grid grid-cols-2">
        {moves.map(({ id, label, disabled }) => {
          const { props, icon } = entry(id);
          return (
            <button key={id} {...props} disabled={disabled} className={EDITOR_MENU_ACTION}>
              {icon}
              {label}
            </button>
          );
        })}
      </div>
      <div className={EDITOR_MENU_LINE} />
      <button {...deleting.props} className={EDITOR_MENU_DELETE}>
        {deleting.icon}
        Delete
      </button>
    </div>
  );
}
