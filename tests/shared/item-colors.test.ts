import { describe, expect, it } from "vitest";

import { COLOR_HEX } from "@/components/tracker/widgets/types";
import { ITEM_COLORS, ITEM_COLOR_PALETTE, itemColor } from "@/lib/shared/item-colors";
import { getTagColorClasses, getTagDotClass, tagColors, TAG_COLORS } from "@/lib/tasks/colors";
import { ACTIVITY_CELL_CLASSES, ACTIVITY_COLORS, getActivityDotClass } from "@/lib/tracker/activities";
import { MOOD_COLORS } from "@/lib/tracker/moods";

describe("assignable item colors", () => {
  it("offers the same complete palette to tags, activities, and moods", () => {
    expect(TAG_COLORS).toEqual(ITEM_COLORS);
    expect(ACTIVITY_COLORS).toEqual(ITEM_COLORS);
    expect(MOOD_COLORS).toEqual(ITEM_COLORS);
    expect(ITEM_COLORS).toHaveLength(23);
    expect(ITEM_COLORS).toEqual(expect.arrayContaining(["olive", "blush", "red", "gray"]));

    for (const color of ITEM_COLORS) {
      expect(getTagColorClasses(color)).toBe(ITEM_COLOR_PALETTE[color].tag);
      expect(getTagDotClass(color)).toBe(getActivityDotClass(color));
      expect(ACTIVITY_CELL_CLASSES[color]).toBe(ITEM_COLOR_PALETTE[color].cell);
      expect(COLOR_HEX[color]).toBe(ITEM_COLOR_PALETTE[color].hex);
      expect(ITEM_COLOR_PALETTE[color].hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("falls back to slate for missing or unknown stored values", () => {
    expect(itemColor(null)).toBe(ITEM_COLOR_PALETTE.slate);
    expect(itemColor("not-a-color")).toBe(ITEM_COLOR_PALETTE.slate);
  });

  it("lists the tag colours a mark can draw, skipping ones that are gone or colourless", () => {
    const tags = [
      { id: "t1", color: null },
      { id: "t2", color: "rose" },
      { id: "t3", color: "sky" },
    ];
    // In tag order, so the mark matches the pills next to it.
    expect(tagColors(["missing", "t1", "t2", "t3"], tags)).toEqual(["rose", "sky"]);
    expect(tagColors(["t3", "t2"], tags)).toEqual(["sky", "rose"]);
    expect(tagColors([], tags)).toEqual([]);
    expect(tagColors(["missing"], tags)).toEqual([]);
    // Never more than the mark can show, however many tags the entity carries.
    expect(tagColors(["t2", "t3"], tags, 1)).toEqual(["rose"]);
  });

  it("paints dots and cells the very colour the charts and widgets use", () => {
    for (const color of ITEM_COLORS) {
      const { hex, dot, cell } = itemColor(color);
      expect(dot).toBe(`bg-[${hex}]`);
      // Opaque: joined hours sit edge to edge, so a translucent fill would show seams.
      expect(cell.split(" ")[0]).toBe(`bg-[${hex}]`);
    }
  });

  it("labels every cell in black or white, whichever reads at 4.5:1", () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const color of ITEM_COLORS) {
      const { hex, cell } = itemColor(color);
      const ink = cell.endsWith(" text-white") ? "#ffffff" : cell.match(/ text-\[(#[0-9a-f]{6})\]$/)![1];
      const [low, high] = [light(hex), light(ink)].sort((a, b) => a - b);
      expect((high + 0.05) / (low + 0.05), color).toBeGreaterThanOrEqual(4.5);
    }
  });
});
